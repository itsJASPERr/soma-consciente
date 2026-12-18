/**
 * Browser-level regression audit.
 * Catches horizontal overflow and clipped headings at mobile, tablet and
 * desktop widths. Runs against built Astro preview, using GitHub runner's Chrome.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { checkWaitlistTracking } from './check-waitlist-tracking.mjs';
import { nextRetreat, retreatEntryPath, upcomingRetreatEditions } from '../src/lib/offerings.ts';

const HOST='http://127.0.0.1:4321';
const BASE='';
const paths=[
 '/',
 '/encuentros/',
 '/encuentros/retiro-enero-2027/',
 '/encuentros/retiro-febrero-2027/',
 '/acompanamiento/',
 '/enfoque/',
 '/nucleo/',
 '/equipo/',
 '/mensajes/',
 '/politica-de-privacidad/',
 '/terminos-y-condiciones/',
 '/biblioteca/',
 '/biblioteca/pausa-de-presencia/',
 '/aulas/',
 '/aulas/jasper/',
 '/aulas/jasper/musica-medicina/',
 '/aulas/jasper/musica-medicina/escuchar/que-es-la-musica/'
];
const widths=[320,375,480,768,1024,1440];
const server=spawn(process.execPath,['./node_modules/astro/bin/astro.mjs','preview','--host','127.0.0.1','--port','4321'],{stdio:['ignore','pipe','pipe'],env:process.env});
let output='';
for(const stream of [server.stdout,server.stderr]) stream.on('data',d=>{output+=String(d).slice(-4000);});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let browser=null;
const errors=[];
try{
  let ready=false;
  for(let i=0;i<70;i++){
    if(server.exitCode!==null) throw new Error('Astro preview exited: '+output);
    try { const r=await fetch(HOST+BASE+'/'); if(r.ok) {ready=true;break;} }
    catch {}
    await sleep(200);
  }
  if(!ready) throw new Error('Astro preview did not start: '+output);
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:375,height:900},deviceScaleFactor:1});
  // Local static-site layout audit: disallow third-party requests so external font
  // CDNs cannot stall navigation. Browser uses deterministic serif/sans fallback.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if(url.hostname==='127.0.0.1') return route.continue();
    return route.abort();
  });
  await mkdir('test-results',{recursive:true});
  for(const width of widths){
    await page.setViewportSize({width,height:900});
    for(const pathname of paths){
      const pageUrl=HOST+BASE+pathname;
      const response=await page.goto(pageUrl,{waitUntil:'load',timeout:12000});
      if(!response?.ok()) {errors.push(width+' '+pathname+' response '+response?.status());continue;}
      await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,60))]));
      const m=await page.evaluate(()=>{
        const viewport=document.documentElement.clientWidth;
        const items=[];
        const interesting=[
          '.site-header .brand',
          '.mobile-dock [data-mobile-menu-open]',
          '.home-hero h1','.home-calendar h3','.home-calendar .journey-link',
          '.theme-toggle','.program-preview__themes li','.home-library h3',
          '.journey-hero h1','.journey-row h2','.journey-resource-list a',
          '.offering h3','.offering__action .btn','.offering__panel',
          '#programa-online-title','.program-waitlist .btn',
          '.page-hero h1','.aula-hero h1','.course-hero h1','.wa-inbox h1',
          '.lesson-heading h1','.lesson-mobile-outline summary',
          '.section-head h2','.course-outline__heading-copy strong'
        ];
        const problems=[];
        for(const selector of interesting){
          const found=Array.from(document.querySelectorAll(selector));
          for(const [i,el] of found.entries()){
            const style=getComputedStyle(el);
            if(style.display==='none'||style.visibility==='hidden') continue;
            const rect=el.getBoundingClientRect();
            if(!rect.width || !rect.height) continue;
            if(rect.left < -2 || rect.right > viewport+2){
              problems.push(selector+'['+i+'] bounds='+rect.left.toFixed(0)+'..'+rect.right.toFixed(0));
            }
            if(el.clientWidth>0 && el.scrollWidth>el.clientWidth+3){
              problems.push(selector+'['+i+'] content='+el.scrollWidth+'/'+el.clientWidth);
            }
          }
        }
        const homeHero = document.querySelector('.home-hero');
        if (homeHero && homeHero.getBoundingClientRect().height < window.innerHeight - 1) {
          problems.push('homepage hero does not fill the first viewport');
        }
        const heroAction = homeHero?.querySelector('.home-hero__action');
        if (heroAction && heroAction.getBoundingClientRect().bottom > window.innerHeight + 1) {
          problems.push('homepage hero action is below the first viewport');
        }
        const feature = document.querySelector('.participation-feature');
        if (feature && viewport <= 680) {
          const photo = document.querySelector('.participation-hero__frame');
          const details = feature.querySelectorAll('.participation-feature__date, .participation-feature__venue, .participation-feature__included, .btn');
          if (photo && Array.from(details).some(node => node.getBoundingClientRect().bottom > photo.getBoundingClientRect().top + 1)) {
            problems.push('the January date, venue, included circles and CTA must appear before the photo on mobile');
          }
        }
        const menu=document.querySelector('[data-mobile-menu-open]');
        const brand=document.querySelector('.site-header .brand');
        const language=document.querySelector('.site-header .header-language');
        const menuVisible=menu&&menu.getBoundingClientRect().width>0;
        if(viewport<=1150){
          if(!menuVisible) problems.push('mobile menu is hidden');
          if (!language || !language.getBoundingClientRect().width) problems.push('language switch is hidden');
          if(menuVisible&&brand&&language&&brand.getBoundingClientRect().right>language.getBoundingClientRect().left-2)
            problems.push('header brand/language collision');
          if(menuVisible && menu.getBoundingClientRect().height < 44) problems.push('mobile menu target is too short');
        } else if (menuVisible) {
          problems.push('mobile menu is visible on desktop');
        }
        const rootWidth=document.documentElement.scrollWidth;
        const bodyWidth=document.body.scrollWidth;
        if(rootWidth>viewport+2 || bodyWidth>viewport+2){
          const culprits=Array.from(document.querySelectorAll('body *')).filter(e=>{
            const cs=getComputedStyle(e);
            if(cs.position==='absolute'||cs.position==='fixed'||cs.display==='none') return false;
            const r=e.getBoundingClientRect();return r.width>0&&(r.left < -2 || r.right > viewport+2);
          }).slice(0,8).map(e=>e.tagName.toLowerCase()+'.'+e.className.toString().split(' ').join('.'));
          problems.push('page overflows viewport: document='+rootWidth+', body='+bodyWidth+', viewport='+viewport+', nodes='+culprits.join(' | '));
        }
        return { viewport,problems };
      });
      if(m.problems.length) errors.push(width+' '+pathname+' :: '+m.problems.join(' ; '));
      if(width===375 && pathname==='/') await page.screenshot({path:'test-results/home-375.png',fullPage:true});
      if(width===375 && pathname==='/aulas/jasper/') await page.screenshot({path:'test-results/aula-375.png',fullPage:true});
      if(width===375 && pathname==='/aulas/jasper/musica-medicina/escuchar/que-es-la-musica/') await page.screenshot({path:'test-results/lesson-375.png',fullPage:true});
    }
    if(width<=1150){
      await page.goto(HOST+BASE+'/',{waitUntil:'load'});
      const menu = page.locator('[data-mobile-menu-open]');
      const dialog = page.locator('#mobile-site-menu');
      await menu.press('Enter');
      assert.ok(await dialog.evaluate(element => element.matches(':modal')), 'mobile menu opens as a modal');
      const bounds = await dialog.boundingBox();
      assert.ok(bounds && bounds.x < 2 && bounds.y < 2 && bounds.width >= width - 2 && bounds.height >= 898, 'mobile menu fills the viewport');
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.activeElement?.hasAttribute('data-mobile-menu-open'));
    }
    console.log('Checked '+width+'px across '+paths.length+' pages');
  }
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const pathname of ['/', '/encuentros/retiro-enero-2027/']) {
      await page.goto(HOST + BASE + pathname);
      const scrollTo = top => page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), top);
      const waitForHeader = visible => page.waitForFunction(visible => {
        const header = document.querySelector('.site-header');
        const bounds = header.getBoundingClientRect();
        const style = getComputedStyle(header);
        return visible
          ? Math.abs(bounds.top) < 1 && style.opacity === '1'
          : bounds.bottom <= 1;
      }, visible);
      const waitForHeaderSurface = translucent => page.waitForFunction(translucent => {
        const header = document.querySelector('.site-header');
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        context.fillStyle = getComputedStyle(header).backgroundColor;
        context.fillRect(0, 0, 1, 1);
        const alpha = context.getImageData(0, 0, 1, 1).data[3];
        return translucent ? Math.abs(alpha - 217) <= 1 : alpha >= 244;
      }, translucent);
      const retreatPage = pathname === '/encuentros/retiro-enero-2027/';
      if (!retreatPage) {
        await scrollTo(0);
        await waitForHeader(true);
        await waitForHeaderSurface(true);
        const clickable = await page.locator('.site-header').evaluate(header => {
          const style = getComputedStyle(header);
          const bounds = header.getBoundingClientRect();
          return style.pointerEvents !== 'none' && bounds.bottom > 1;
        });
        assert.equal(clickable, true, 'homepage header is clickable without scrolling');
        await scrollTo(380);
        await waitForHeader(false);
        await scrollTo(width === 375 ? 0 : 48);
        await waitForHeader(true);
        await waitForHeaderSurface(true);
      } else {
        await scrollTo(0);
        await waitForHeader(true);
        await waitForHeaderSurface(false);
        const date = await page.locator('.retreat-hero__date').boundingBox();
        const action = await page.locator('.retreat-hero .retreat-button').boundingBox();
        const film = await page.locator('.retreat-hero video').boundingBox();
        assert.ok(film && film.y <= 1 && film.height >= 899, 'retreat video fills the first viewport');
        assert.ok(date && date.y >= 0 && date.y + date.height < 900, 'retreat date appears in the first viewport');
        assert.ok(action && action.y + action.height < 900, 'retreat action appears in the first viewport');
        await scrollTo(380);
        await waitForHeader(width !== 375);
      }

      if (width === 375) {
        const menu = page.locator('[data-mobile-menu-open]');
        const bounds = await menu.boundingBox();
        assert.ok(bounds && bounds.y >= 830 && bounds.y + bounds.height <= 900, 'mobile navigation stays at the bottom while scrolling');
        await menu.click();
        await page.locator('[data-mobile-menu-close]').click();
        await page.locator('#mobile-site-menu').waitFor({ state: 'hidden' });
      }

      await scrollTo(0);
      await waitForHeader(true);
    }
  }
  console.log('Checked header scroll behavior on mobile and desktop');

  const checkHeroVolume = async (selector) => {
    const hero = page.locator(selector);
    const video = hero.locator('video');
    await page.waitForFunction(selector => document.querySelector(selector + ' video').dataset.filmReady === 'true', selector);
    await video.evaluate(media => media.pause());
    assert.equal(await video.evaluate(media => media.muted && media.volume === 0.6), true);
    await hero.locator('.retreat-reel__volume button').click();
    assert.equal(await video.evaluate(media => !media.muted && media.volume === 0.6), true);
  };
  const checkCenteredActions = async (selector) => {
    const offset = await page.locator(selector).evaluate(group => {
      const actions = Array.from(group.querySelectorAll(':scope > a, :scope > button'), action => action.getBoundingClientRect());
      const left = Math.min(...actions.map(action => action.left));
      const right = Math.max(...actions.map(action => action.right));
      const hero = group.closest('.home-hero, .retreat-hero').getBoundingClientRect();
      return Math.abs((left + right - hero.left - hero.right) / 2);
    });
    assert.ok(offset <= 2, selector + ' actions should be centered');
  };
  for (const [width, height] of [[320, 570], [390, 844], [667, 375]]) {
    await page.setViewportSize({ width, height });
    for (const locale of ['es', 'en']) {
      await page.goto(HOST + '/' + locale + '/encuentros/retiro-enero-2027/');
      const dock = page.locator('body > .mobile-dock');
      const dockBounds = await dock.boundingBox();
      const retreatControls = ['.retreat-hero .retreat-button', '.retreat-hero .retreat-reel__pause', '.retreat-hero .retreat-reel__volume button'];
      for (const selector of retreatControls) {
        const control = page.locator(selector);
        const bounds = await control.boundingBox();
        assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height < dockBounds.y, locale + ' ' + width + '×' + height + ' ' + selector + ' fits above the dock');
        await control.click({ trial: true });
      }
      assert.match(await page.locator('.retreat-hero video source').getAttribute('src'), /retiro-soma-enero-2027\.mp4$/);
      await checkCenteredActions('.retreat-hero .journey-actions');
      await checkHeroVolume('.retreat-hero');
      await page.goto(HOST + '/' + locale + '/');
      const heroFilm = page.locator('.home-hero video');
      assert.match(await heroFilm.locator('source').getAttribute('src'), /cuerpo-en-movimiento\.mp4$/);
      assert.equal(await heroFilm.evaluate(video => video.muted && video.loop), true);
      const homeDock = await dock.boundingBox();
      for (const selector of ['.home-hero__action', '.home-hero__dates', '.home-hero .retreat-reel__pause', '.home-hero .retreat-reel__volume button']) {
        const control = page.locator(selector);
        const bounds = await control.boundingBox();
        assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height < homeDock.y, locale + ' ' + width + '×' + height + ' ' + selector + ' fits above the dock');
        await control.click({ trial: true });
      }
      await checkCenteredActions('.home-hero__actions');
      await checkHeroVolume('.home-hero');
    }
  }

  for (const width of [1151, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [locale, alternate] of [['en', 'Español'], ['es', 'English']]) {
      const pathname = '/' + locale + '/encuentros/retiro-enero-2027/';
      await page.goto(HOST + pathname);
      const heroEnd = await page.locator('.retreat-hero').evaluate(hero => hero.getBoundingClientRect().bottom);
      await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), heroEnd);
      assert.ok(await page.getByRole('link', { name: alternate, exact: true }).isVisible());
      const offset = await page.evaluate(() => {
        window.scrollTo({ left: 100, behavior: 'instant' });
        return window.scrollX;
      });
      assert.equal(offset, 0, pathname + ' scrolls sideways at ' + width + 'px');
    }
  }
  console.log('Checked desktop horizontal scroll in both languages');

  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const locale of ['es', 'en']) {
      const homePath = '/' + locale + '/';
      const retreatPath = '/' + locale + retreatEntryPath;
      const navName = locale === 'es' ? 'Encuentros' : 'Retreats';
      const datesName = locale === 'es' ? 'Otras fechas' : 'Other dates';
      const backName = locale === 'es' ? 'Volver al retiro' : 'Back to the retreat';
      const currentName = locale === 'es' ? 'Edición que estás viendo' : 'Current edition';
      await page.goto(HOST + homePath);
      await checkCenteredActions('.home-hero__actions');
      if (width < 1151) {
        await page.locator('[data-mobile-menu-open]').click();
        const menu = page.locator('#mobile-site-menu');
        const menuLink = menu.locator('.mobile-menu__primary').getByRole('link', { name: navName, exact: true });
        assert.equal(await menuLink.getAttribute('href'), retreatPath);
        await menuLink.click();
        await page.waitForURL(HOST + retreatPath);
        await menu.waitFor({ state: 'hidden' });
        await page.goto(HOST + homePath);
      }
      const nav = page.locator(width < 1151 ? 'body > .mobile-dock' : '.desktop-nav');
      const navLink = nav.getByRole('link', { name: navName, exact: true });
      assert.equal(await navLink.getAttribute('href'), retreatPath);
      await navLink.click();
      await page.waitForURL(HOST + retreatPath);
      if (!nextRetreat) continue;
      await page.locator('.retreat-hero').waitFor();
      assert.equal(await navLink.getAttribute('aria-current'), 'page');
      await checkCenteredActions('.retreat-hero .journey-actions');
      for (const [action, next] of [
        ['.retreat-hero .journey-actions', '#cronograma'],
        ['#cronograma .retreat-next-action', '#impresiones'],
        ['#impresiones .retreat-next-action', '#equipo'],
        ['#equipo .retreat-team__action', '#inversion'],
        ['#inversion .retreat-next-action', '#participar'],
      ]) {
        const link = page.locator(action).getByRole('link');
        assert.equal(await link.count(), 1);
        assert.equal(await link.getAttribute('href'), next);
        await link.click();
        await page.waitForURL(HOST + retreatPath + next);
        await page.locator(next + ':target').waitFor();
      }
      const alternateEdition = upcomingRetreatEditions.at(1);
      if (!alternateEdition) {
        assert.equal(await page.locator('.retreat-join__dates, #otras-fechas').count(), 0);
        continue;
      }
      const otherDates = page.locator('#participar').getByRole('link', { name: datesName, exact: true });
      await otherDates.click();
      await page.waitForURL(HOST + retreatPath + '#otras-fechas');
      const dates = page.locator('#otras-fechas:target');
      await dates.getByRole('heading', { name: datesName, exact: true }).waitFor();
      assert.equal(await dates.locator('[aria-current="true"]').getByText(currentName, { exact: true }).count(), 1);
      await dates.getByRole('link', { name: backName }).click();
      await page.waitForURL(HOST + retreatPath + '#retiro');
      await otherDates.click();
      await page.waitForURL(HOST + retreatPath + '#otras-fechas');
      const alternatePath = '/' + locale + alternateEdition.href;
      await dates.locator('a[href="' + alternatePath + '"]').click();
      await page.waitForURL(HOST + alternatePath);
      assert.equal(await navLink.getAttribute('aria-current'), 'location');
      const booking = page.locator('#participar button[data-offering-signup]');
      if (await booking.count()) {
        assert.equal(await booking.getAttribute('data-offering-signup'), alternateEdition.slug);
        await booking.click();
        await page.waitForURL(HOST + alternatePath + 'solicitud/');
        await page.locator('#program-launch-dialog[open]').waitFor();
      } else {
        assert.equal(await page.locator('#participar a[href^="https://wa.me/"]').count(), 1);
      }
    }
  }
  console.log('Checked centered hero actions, sequential retreat links, edition selection and booking in both languages');

  await page.setViewportSize({width:375,height:900});
  await page.goto(HOST+BASE+'/');
  const openMobileMenu = () => page.locator('[data-mobile-menu-open]').click();
  const themeToggle = page.locator('#mobile-site-menu').getByRole('switch', { name: 'Modo oscuro' });
  const waitForDarkMode = checked => page.waitForFunction(checked => (
    document.querySelector('[data-theme-toggle]')?.getAttribute('aria-checked') === String(checked)
  ), checked);
  await page.emulateMedia({ colorScheme: 'dark' });
  const chromeTheme = await page.context().newCDPSession(page);
  await chromeTheme.send('Emulation.setAutoDarkModeOverride', { enabled: true });
  await waitForDarkMode(true);
  const darkBackground = await page.locator('body').evaluate(body => getComputedStyle(body).backgroundColor);
  await openMobileMenu();
  await themeToggle.press('Space');
  await waitForDarkMode(false);
  const lightBackground = await page.locator('body').evaluate(body => getComputedStyle(body).backgroundColor);
  assert.notEqual(lightBackground, darkBackground);
  const lightScheme = await page.locator('html').evaluate(html => getComputedStyle(html).colorScheme);
  assert.deepEqual(lightScheme.split(' ').sort(), ['light', 'only']);
  assert.equal(await page.locator('meta[name="color-scheme"]').getAttribute('content'), 'only light');
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'), '#f7f1e8');
  await page.locator('[data-mobile-menu-close]').click();
  await page.goto(HOST + BASE + '/biblioteca/');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  assert.equal(await page.locator('meta[name="color-scheme"]').getAttribute('content'), 'only light');
  assert.equal(await page.locator('.site-header').evaluate(header => getComputedStyle(header).backgroundColor), 'rgb(247, 241, 232)');
  await openMobileMenu();
  await themeToggle.click();
  await waitForDarkMode(true);
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  assert.equal(await page.locator('meta[name="color-scheme"]').getAttribute('content'), 'dark');
  await waitForDarkMode(true);
  await chromeTheme.send('Emulation.setAutoDarkModeOverride', { enabled: false });
  await chromeTheme.detach();
  await page.evaluate(() => localStorage.removeItem('soma-theme'));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(HOST + BASE + '/');

  const homeMethod = page.locator('#metodologia');
  const emblem = homeMethod.locator('.program-preview__emblem img');
  await emblem.scrollIntoViewIfNeeded();
  assert(await emblem.evaluate(async image => {
    await image.decode();
    const imageBounds = image.getBoundingClientRect();
    const holder = image.parentElement;
    const holderBounds = holder.getBoundingClientRect();
    return image.naturalWidth === 520 && image.naturalHeight === 405
      && !image.closest('.program-preview__window')
      && getComputedStyle(image).objectFit === 'contain'
      && imageBounds.left > holderBounds.left && imageBounds.top > holderBounds.top
      && imageBounds.right < holderBounds.right && imageBounds.bottom < holderBounds.bottom;
  }), 'The original SOMA logo fits inside its frame');
  const homeLibrary = page.locator('.home-library');
  assert.equal(await homeLibrary.locator('img').count(), 1);
  await homeLibrary.getByRole('link', { name: /Una pausa de presencia/ }).waitFor();
  await page.getByRole('link', { name: 'Empezar el recorrido' }).click();
  await page.waitForURL('**/#recorrido');
  await page.getByRole('heading', { name: 'Hacé una pausa.' }).waitFor();
  const gesture = page.locator('[data-soma-gesture]').filter({ hasText: 'Escuchar' });
  const recall = page.locator('[data-soma-recall]');
  assert.equal(await recall.isVisible(), false);
  await gesture.locator('summary').click();
  await recall.waitFor();
  assert.equal(
    await recall.locator('[data-soma-recall-text]').textContent(),
    await gesture.locator('[data-soma-gesture-text]').textContent(),
  );
  await gesture.locator('summary').click();
  await recall.waitFor({ state: 'hidden' });
  const homeEvents = page.locator('.home-hero').getByRole('link', { name: 'Ver próximas fechas' });
  await homeEvents.click();
  await page.waitForURL('**/#proximos-encuentros');
  await page.locator('.home-calendar').getByRole('heading', { name: 'Próximas fechas' }).waitFor();
  const facilitatorLinks = page.locator('.program-preview__themes a');
  assert.equal(await facilitatorLinks.count(), 4);
  const profiles = await facilitatorLinks.evaluateAll(links => links.map(link => ({
    href: link.getAttribute('href'),
    height: link.getBoundingClientRect().height,
  })));
  assert.deepEqual(profiles.map(profile => profile.href), [
    '/equipo/#nicole', '/equipo/#jasper', '/equipo/#yanina', '/equipo/#nico-pacha',
  ]);
  assert(profiles.every(profile => profile.height >= 44), 'Facilitator links have a 44px target');
  await facilitatorLinks.last().click();
  await page.waitForURL('**/equipo/#nico-pacha');
  await page.locator('article#nico-pacha').waitFor();
  await page.goto(HOST+BASE+'/');
  const hasUmami = (await page.locator('script[data-website-id]').count()) === 1;
  const januaryEdition = 'retiro-enero-2027';
  const februaryEdition = 'retiro-febrero-2027';
  const februaryPath = '/encuentros/' + februaryEdition + '/';
  const januaryRequest = '/encuentros/' + januaryEdition + '/solicitud/';
  const februaryRequest = februaryPath + 'solicitud/';
  const selectedPayment = dialog => dialog.locator('input[name="payment-plan"]:checked').inputValue();
  const verifyRetreatCta = async (link, action, placement, edition) => {
    assert.equal(await link.getAttribute('data-umami-event'), hasUmami ? 'retreat_' + action + '_clicked' : null);
    assert.equal(await link.getAttribute('data-umami-event-placement'), hasUmami ? placement : null);
    assert.equal(await link.getAttribute('data-umami-event-retreat_edition'), hasUmami && edition ? edition : null);
  };
  const verifyHeaderCta = async () => {
    const cta = page.locator('.desktop-nav > a').filter({ hasText: /^Encuentros$/ });
    assert.equal(await cta.count(), 1);
    assert.equal(await cta.getAttribute('href'), retreatEntryPath);
    await verifyRetreatCta(cta, nextRetreat ? 'details' : 'listing', 'site_header', nextRetreat?.pageSlug);
  };
  const homeCalendar = page.locator('.home-calendar');
  await verifyHeaderCta();
  const january = homeCalendar.locator('.home-calendar__event--featured');
  const february = homeCalendar.locator('.home-calendar__event').filter({ hasText: '15 y 16 de febrero de 2027' });
  await verifyRetreatCta(january.locator('h3 a'), 'details', 'home_calendar_title', januaryEdition);
  const februaryHomeLink = february.getByRole('link', { name: 'Ver el encuentro' });
  await verifyRetreatCta(februaryHomeLink, 'details', 'home_calendar_link', februaryEdition);
  assert.equal(await februaryHomeLink.getAttribute('href'), februaryPath);
  await februaryHomeLink.click();
  await page.waitForURL('**' + februaryPath);
  await page.goto(HOST + BASE + '/');
  const homeDetails = january.getByRole('link', { name: 'Ver el encuentro' });
  await verifyRetreatCta(homeDetails, 'details', 'home_calendar_link', januaryEdition);
  await homeDetails.click();
  await page.waitForURL('**/encuentros/retiro-enero-2027/');
  const retreatHero = page.locator('.retreat-hero');
  await verifyHeaderCta();
  assert.equal(await page.locator('[data-retreat-pricing]').count(), hasUmami ? 1 : 0);
  const schedule = retreatHero.getByRole('link', { name: 'Ver el cronograma' });
  await verifyRetreatCta(schedule, 'schedule', 'retreat_hero', januaryEdition);
  await schedule.click();
  await page.waitForURL('**/encuentros/retiro-enero-2027/#cronograma');
  await page.locator('#cronograma:target').waitFor();
  await page.waitForFunction(() => {
    const offset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBlockStart);
    const schedule = document.querySelector('#cronograma').getBoundingClientRect();
    return Math.abs(schedule.top - offset) <= 2;
  });
  const film = retreatHero.locator('video');
  assert.notEqual(await film.getAttribute('loop'), null);
  assert.notEqual(await film.getAttribute('playsinline'), null);
  assert.match(await film.locator('source').getAttribute('src'), /retiro-soma-enero-2027\.mp4$/);
  await film.evaluate(video => {
    if (!video.muted) throw new Error('The retreat film should start muted.');
  });
  assert.equal(await retreatHero.locator('.retreat-reel__pause').count(), 1);
  const journey = page.locator('#cronograma');
  assert.equal(await journey.locator('.retreat-day').count(), 2);
  assert.deepEqual(await journey.locator('.timeline-event:has(.retreat-day) > time').evaluateAll(
    dates => dates.map(date => date.dateTime)
  ), ['2027-01-23', '2027-01-24']);
  const circleDates = () => journey.locator('.timeline-event:has(.timeline-card--circle) > time.timeline-event__date')
    .evaluateAll(dates => dates.map(date => date.dateTime));
  assert.deepEqual(await circleDates(), ['2027-02-07', '2027-02-21', '2027-03-07', '2027-03-21']);
  const circleCards = journey.locator('.timeline-card--circle');
  assert.deepEqual(await circleCards.locator('.timeline-card__day').allTextContents(), ['Tierra', 'Agua', 'Fuego', 'Aire']);
  for (const [index, [element, facilitator]] of [
    ['tierra', 'Yanina Noelia Landriel'],
    ['agua', 'Jasper Meyer'],
    ['fuego', 'Nico Pacha'],
    ['aire', 'Nicole Rosignoli Miranda'],
  ].entries()) {
    const card = circleCards.nth(index);
    const image = card.locator('img');
    assert.equal(await image.getAttribute('src'), '/media/retreat/elementos/' + element + '.webp');
    await image.scrollIntoViewIfNeeded();
    assert(await image.evaluate(async photo => {
      await photo.decode();
      return photo.naturalWidth > 0;
    }));
    const reveal = card.locator('summary');
    await reveal.press('Enter');
    assert(await card.getByText(facilitator, { exact: true }).isVisible());
    await reveal.press('Enter');
    assert(await card.getByText(facilitator, { exact: true }).isHidden());
  }
  assert.equal(await journey.getByText('Los horarios se comparten por WhatsApp después de los días presenciales.').count(), 1);
  assert.equal(await page.getByText('Volver a enraizar').count(), 0);
  assert.equal(await page.getByText('Fase 3').count(), 0);
  assert.equal(await page.getByRole('heading', { name: 'Un camino en 3 fases' }).count(), 0);
  const firstSchedule = journey.locator('.retreat-day__details').first();
  assert.equal(await firstSchedule.getAttribute('open'), null);
  await firstSchedule.locator('summary').click();
  assert.equal(await firstSchedule.locator('.retreat-timeline li').count(), 7);
  assert.ok(await firstSchedule.getAttribute('open') !== null);
  await firstSchedule.locator('summary').click();

  const hasRetreatRequests = (await page.locator('form[data-retreat-edition]').count()) === 1;
  const timelineAction = journey.locator('.retreat-next-action .retreat-button');
  assert.equal(await timelineAction.getAttribute('href'), '#impresiones');
  if (process.env.REQUIRE_WAITLIST_TRACKING === 'true') assert.ok(hasRetreatRequests);
  const registration = page.locator('#participar').getByRole('link', { name: 'Hacer una consulta por WhatsApp' });
  await verifyRetreatCta(registration, 'whatsapp', 'retreat_registration', januaryEdition);
  const retreatLink = new URL(await registration.getAttribute('href'));
  assert.equal(retreatLink.origin, 'https://wa.me');
  assert.match(retreatLink.searchParams.get('text'), /23 y 24 de enero/);
  if (hasRetreatRequests) {
    const originalViewport = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 570 });
    const requestButton = page.locator('#participar').getByRole('button', { name: 'Solicitar un lugar' });
    await verifyRetreatCta(requestButton, 'registration', 'retreat_registration', januaryEdition);
    await requestButton.click();
    const dialog = page.getByRole('dialog', { name: 'Solicitá tu lugar' });
    assert.equal(await selectedPayment(dialog), 'undecided');
    await page.waitForURL('**' + januaryRequest);
    const layout = await dialog.evaluate(element => {
      const body = element.querySelector('[role="region"]');
      const close = element.querySelector('button[aria-label="Cerrar"]');
      const startTop = close.getBoundingClientRect().top;
      body.scrollTop = body.scrollHeight;
      return {
        scrolled: body.scrollTop > 0,
        headerStayed: Math.abs(close.getBoundingClientRect().top - startTop) < 1,
        modalClips: getComputedStyle(element).overflow === 'hidden',
        scrollbarHidden: getComputedStyle(body).scrollbarWidth === 'none',
        fitsWidth: body.scrollWidth <= body.clientWidth,
      };
    });
    assert.deepEqual(layout, { scrolled: true, headerStayed: true, modalClips: true, scrollbarHidden: true, fitsWidth: true });
    await page.waitForFunction(() => !document.querySelector('dialog[open]').getAnimations().length);
    const closing = await dialog.evaluate(element => {
      element.querySelector('button[aria-label="Cerrar"]').click();
      return element.open && element.hasAttribute('data-closing') &&
        element.getAnimations().some(animation => animation.transitionProperty === 'opacity');
    });
    assert.ok(closing, 'Close should leave the dialog open for its opacity transition');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForURL('**/encuentros/' + januaryEdition + '/#cronograma');
    await page.setViewportSize(originalViewport);
  }
  const pricing = page.locator('#inversion');
  for (const [label, id] of [
    ['Pago único', 'single'],
    ['2 pagos', '2_payments'],
    ['3 pagos', '3_payments'],
    ['4 pagos', '4_payments'],
  ]) {
    const plan = pricing.getByRole('article', { name: label, exact: true });
    if (!hasRetreatRequests) continue;
    const cta = plan.getByRole('link', { name: 'Elegir este plan · ' + label, exact: true });
    await verifyRetreatCta(cta, 'payment_plan', 'retreat_pricing', januaryEdition);
    assert.equal(await cta.getAttribute('href'), '#participar');
    assert.equal(await cta.getAttribute('data-umami-event-payment_plan'), hasUmami ? id : null);
    assert.equal(await cta.getAttribute('data-payment-plan'), id);
  }
  if (hasRetreatRequests) {
    const trackerEvents = () => page.evaluate(() => window.retreatRequestEvents);
    await page.evaluate(() => {
      window.retreatRequestEvents = [];
      window.umami = { track: (...args) => window.retreatRequestEvents.push(args) };
    });
    const submissions = [];
    const reference = 'SOMA-111122223333';
    const endpoint = '**/api/waitlist';
    await page.route(endpoint, async route => {
      submissions.push(route.request().postDataJSON());
      const status = [503, 201, 200][submissions.length - 1];
      await route.fulfill({ status, json: status === 503 ? { error: 'unavailable' } : { reference, paymentPlan: '2_payments', rebates: ['with_friend', 'own_tent'] } });
    });

    const plan = pricing.getByRole('link', { name: 'Elegir este plan · 2 pagos' });
    const openRequest = async () => {
      await plan.click();
      await page.waitForURL('**/encuentros/' + januaryEdition + '/#participar');
      assert.equal(await page.locator('#participar [data-retreat-plan-summary]').innerText(), '2 pagos');
      await page.locator('#participar').getByRole('button', { name: 'Solicitar un lugar' }).click();
      await page.waitForURL('**' + januaryRequest);
      const dialog = page.getByRole('dialog', { name: 'Solicitá tu lugar' });
      assert.equal(await selectedPayment(dialog), '2_payments');
      assert.equal(await dialog.getByRole('radio', { name: 'WhatsApp' }).isChecked(), true);
      await dialog.getByLabel('Tu nombre').fill('Persona de prueba');
      await dialog.getByRole('radio', { name: 'Correo electrónico' }).check();
      await dialog.getByLabel('Tu correo electrónico').fill('retreat-test@example.com');
      await dialog.getByRole('checkbox', { name: /10% de descuento/ }).check();
      await dialog.getByRole('checkbox', { name: /50.000 de descuento/ }).check();
      const legal = dialog.locator('#request-legal');
      assert.equal(await legal.getByRole('link', { name: 'Términos y condiciones' }).getAttribute('href'), '/terminos-y-condiciones/');
      assert.equal(await legal.getByRole('link', { name: 'Política de privacidad' }).getAttribute('href'), '/politica-de-privacidad/');
      const send = dialog.getByRole('button', { name: 'Enviar solicitud' });
      assert.equal(await send.isDisabled(), true);
      await dialog.getByRole('checkbox', { name: /Acepto que SOMA/ }).check();
      await send.click();
      return dialog;
    };

    const dialog = await openRequest();
    await dialog.getByText('No pudimos guardar tu solicitud.', { exact: false }).waitFor();
    assert.deepEqual(await trackerEvents(), []);
    await dialog.getByRole('button', { name: 'Enviar solicitud' }).click();
    const receipt = page.getByRole('dialog', { name: 'Recibimos tu solicitud' });
    await receipt.getByText(reference, { exact: true }).waitFor();
    await page.waitForURL('**' + januaryRequest + 'recibida/');
    assert.equal(await receipt.getByRole('button', { name: 'Enviar solicitud' }).count(), 0);
    await receipt.getByText(/te va a contactar por correo electrónico/).waitFor();
    const handoff = receipt.getByRole('link', { name: 'Continuar por WhatsApp' });
    await verifyRetreatCta(handoff, 'whatsapp', 'retreat_confirmation', januaryEdition);
    const prepared = new URL(await handoff.getAttribute('href'));
    assert.equal(prepared.origin, retreatLink.origin);
    assert.equal(prepared.pathname, retreatLink.pathname);
    const message = prepared.searchParams.get('text');
    for (const detail of [reference, '23 y 24 de enero', '2 cuotas de $330.000', '10% de descuento', '$50.000 de descuento']) assert.ok(message.includes(detail));
    assert.ok(!message.includes('retreat-test@example.com'));
    assert.equal(submissions[1].offering, 'encuentro-enero');
    assert.equal(submissions[1].paymentPlan, '2_payments');
    assert.deepEqual(submissions[1].rebates, ['with_friend', 'own_tent']);
    const expectedEvents = hasUmami
      ? [['retreat_request_submitted', { channel: 'email', retreat_edition: januaryEdition, payment_plan: '2_payments' }]]
      : [];
    assert.deepEqual(await trackerEvents(), expectedEvents);
    await receipt.getByRole('button', { name: 'Cerrar' }).click();
    await receipt.waitFor({ state: 'hidden' });
    await page.waitForURL('**/encuentros/' + januaryEdition + '/#participar');

    await openRequest();
    await receipt.getByText(reference, { exact: true }).waitFor();
    assert.deepEqual(await trackerEvents(), expectedEvents);
    await page.reload();
    await receipt.getByText(reference, { exact: true }).waitFor();
    await page.goBack();
    await receipt.waitFor({ state: 'hidden' });
    await page.waitForURL('**/encuentros/' + januaryEdition + '/#participar');
    await page.unroute(endpoint);
  }
  await page.goto(HOST+BASE+'/encuentros/');
  const encounter = page.locator('article#encuentro-enero');
  const eventCard = encounter.locator('.event-card--featured');
  const eventPhoto = encounter.locator('.journey-photo__image').first();
  await eventPhoto.evaluate(image => image.decode());
  const cardDetails = eventCard.getByRole('link', { name: 'Ver programa y precios' });
  await verifyRetreatCta(cardDetails, 'details', 'event_card_details', januaryEdition);
  await cardDetails.click();
  await page.waitForURL('**/encuentros/retiro-enero-2027/');
  await page.goto(HOST+BASE+'/encuentros/');
  const cardRegistration = eventCard.getByRole('link', { name: hasRetreatRequests ? 'Solicitar un lugar' : 'Solicitar inscripción' });
  await verifyRetreatCta(cardRegistration, hasRetreatRequests ? 'registration' : 'whatsapp', 'event_card_registration', januaryEdition);
  await verifyHeaderCta();
  const encounterLink = retreatLink;
  assert.equal(await cardRegistration.getAttribute('href'), hasRetreatRequests ? januaryRequest : encounterLink.href);
  const doorLink = new URL(await page.locator('article#puerta-abierta').getByRole('link', { name: 'Avisame la fecha' }).getAttribute('href'));
  assert.equal(doorLink.pathname, encounterLink.pathname);
  assert.match(doorLink.searchParams.get('text'), /Puerta Abierta/);
  const februaryCard = encounter.locator('#encuentro-febrero');
  const februaryDetails = februaryCard.getByRole('link', { name: 'Ver programa y precios' });
  const februaryRegistration = februaryCard.getByRole('link', { name: hasRetreatRequests ? 'Solicitar un lugar' : 'Solicitar inscripción' });
  await verifyRetreatCta(februaryDetails, 'details', 'event_card_details', februaryEdition);
  await verifyRetreatCta(februaryRegistration, hasRetreatRequests ? 'registration' : 'whatsapp', 'event_card_registration', februaryEdition);
  const februaryRegistrationUrl = await februaryRegistration.getAttribute('href');
  if (hasRetreatRequests) assert.equal(februaryRegistrationUrl, februaryRequest);
  await februaryDetails.click();
  await page.waitForURL('**' + februaryPath);
  assert.match(await page.locator('.retreat-hero video source').getAttribute('src'), /cuerpo-en-movimiento\.mp4$/);
  assert.deepEqual(await circleDates(), ['2027-03-02', '2027-03-16', '2027-03-30', '2027-04-13']);
  assert.deepEqual(await circleDates(), ['2027-03-02', '2027-03-16', '2027-03-30', '2027-04-13']);
  const februaryJoin = page.locator('#participar').getByRole('link', { name: 'Hacer una consulta por WhatsApp' });
  await verifyRetreatCta(februaryJoin, 'whatsapp', 'retreat_registration', februaryEdition);
  const februaryWhatsapp = new URL(await februaryJoin.getAttribute('href'));
  assert.equal(februaryWhatsapp.pathname, encounterLink.pathname);
  assert.match(februaryWhatsapp.searchParams.get('text'), /15 y 16 de febrero/);
  if (!hasRetreatRequests) assert.equal(februaryWhatsapp.href, februaryRegistrationUrl);
  const februaryPricing = page.locator('.retreat-plan__action');
  assert.equal(await februaryPricing.count(), hasRetreatRequests ? 4 : 0);
  if (hasRetreatRequests) {
    await page.goto(HOST + februaryRequest + 'recibida/');
    await page.waitForURL('**' + februaryRequest);
    const dialog = page.getByRole('dialog', { name: 'Solicitá tu lugar' });
    assert.equal(await selectedPayment(dialog), 'undecided');
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
  }
  await page.goto(HOST + BASE + '/encuentros/');
  await page.getByRole('link', { name: 'Conocer los círculos', exact: true }).click();
  assert.equal(new URL(page.url()).hash, '#circulos');
  const integrationDates = page.getByRole('link', { name: 'Ver fechas del retiro' });
  await verifyRetreatCta(integrationDates, 'listing', 'integration_page', nextRetreat?.pageSlug);
  assert.equal(await integrationDates.getAttribute('href'), nextRetreat
    ? nextRetreat.href + (upcomingRetreatEditions.length > 1 ? '#otras-fechas' : '')
    : '/encuentros/#proximas-fechas');
  const hasCircleRequests = (await page.locator('form[data-request-offering="circulos"]').count()) === 1;
  if (process.env.REQUIRE_WAITLIST_TRACKING === 'true') assert.ok(hasCircleRequests);
  if (hasCircleRequests) {
    const circleCta = page.getByRole('button', { name: 'Quiero participar' });
    assert.equal(await circleCta.getAttribute('data-umami-event'), hasUmami ? 'circle_registration_clicked' : null);
    const circleFormUrl = '/acompanamiento/solicitud/';
    const reference = 'SOMA-000011112222';
    const endpoint = '**/api/waitlist';
    const submissions = [];
    await page.evaluate(() => {
      window.circleEvents = [];
      window.umami = { track: (...args) => window.circleEvents.push(args) };
    });
    await page.route(endpoint, async route => {
      submissions.push(route.request().postDataJSON());
      await route.fulfill({
        status: submissions.length === 1 ? 201 : 200,
        json: { reference, paymentPlan: null, rebates: [] },
      });
    });
    const receipt = page.getByRole('dialog', { name: 'Recibimos tu solicitud' });
    const submitCircle = async () => {
      await circleCta.click();
      await page.waitForURL('**' + circleFormUrl);
      const dialog = page.getByRole('dialog', { name: 'Solicitá participar' });
      assert.equal(await dialog.locator('input[name="payment-plan"], input[name="rebates"]').count(), 0);
      assert.equal(await dialog.getByRole('radio', { name: 'WhatsApp' }).isChecked(), true);
      await dialog.getByLabel('Tu nombre').fill('Persona de prueba');
      await dialog.getByRole('radio', { name: 'Correo electrónico' }).check();
      await dialog.getByLabel('Tu correo electrónico').fill('circle-test@example.com');
      assert.equal(await dialog.getByRole('button', { name: 'Enviar solicitud' }).isDisabled(), true);
      await dialog.getByRole('link', { name: 'Política de privacidad' }).waitFor();
      await dialog.getByRole('link', { name: 'Términos y condiciones' }).waitFor();
      await dialog.getByRole('checkbox', { name: /Acepto que SOMA/ }).check();
      await dialog.getByRole('button', { name: 'Enviar solicitud' }).click();
      await page.waitForURL('**' + circleFormUrl + 'recibida/');
      await receipt.getByText(reference, { exact: true }).waitFor();
    };

    await submitCircle();
    await receipt.getByText(/los horarios y los pasos para sumarte al círculo/).waitFor();
    const handoff = receipt.getByRole('link', { name: 'Continuar por WhatsApp' });
    assert.equal(await handoff.getAttribute('data-umami-event'), hasUmami ? 'circle_whatsapp_clicked' : null);
    const circleLink = new URL(await handoff.getAttribute('href'));
    assert.equal(circleLink.pathname, encounterLink.pathname);
    const text = circleLink.searchParams.get('text');
    assert.ok(text.includes('círculo de integración online') && text.includes(reference));
    assert.ok(!text.includes('circle-test@example.com'));
    assert.deepEqual(submissions[0], {
      offering: 'circulos', name: 'Persona de prueba', channel: 'email', contact: 'circle-test@example.com', consent: 'circle-1',
    });
    await receipt.getByRole('button', { name: 'Cerrar' }).click();
    await page.waitForURL('**/acompanamiento/#circulos');
    await submitCircle();
    assert.deepEqual(await page.evaluate(() => window.circleEvents), hasUmami ? [['circle_request_submitted', { channel: 'email' }]] : []);
    await page.reload();
    await receipt.getByText(reference, { exact: true }).waitFor();
    await page.goBack();
    await page.waitForURL('**/acompanamiento/#circulos');
    await receipt.waitFor({ state: 'hidden' });
    await page.unroute(endpoint);

    await page.goto(HOST + BASE + circleFormUrl + 'recibida/');
    await page.waitForURL('**' + circleFormUrl);
    await page.getByRole('dialog', { name: 'Solicitá participar' }).waitFor();
    await page.getByRole('button', { name: 'Cerrar' }).click();
    await page.waitForURL('**/acompanamiento/');
  } else {
    const circleCta = page.getByRole('link', { name: 'Quiero participar' });
    assert.equal(await circleCta.getAttribute('data-umami-event'), null);
    const circleLink = new URL(await circleCta.getAttribute('href'));
    assert.equal(circleLink.pathname, encounterLink.pathname);
    assert.match(circleLink.searchParams.get('text'), /círculo semanal/);
  }
  const mobileMenu = page.locator('#mobile-site-menu');
  await openMobileMenu();
  await mobileMenu.getByRole('link', { name: 'Comunidad de WhatsApp', exact: true }).click();
  await page.waitForURL('**/acompanamiento/#grupo-whatsapp');
  await mobileMenu.waitFor({ state: 'hidden' });
  const groupLink = new URL(await page.getByRole('link', { name: 'Unirme al grupo' }).getAttribute('href'));
  assert.equal(groupLink.origin, 'https://chat.whatsapp.com');
  const teamMembers = [
    ['Nicole Rosignoli Miranda', 'Nicole', 'nicole'],
    ['Yanina Noelia Landriel', 'Yanina', 'yanina'],
    ['Nico Pacha', 'Nico Pacha', 'nico-pacha'],
    ['Jasper Meyer', 'Jasper', 'jasper'],
  ];
  await page.goto(HOST+BASE+'/encuentros/retiro-enero-2027/');
  const retreatTeam = page.getByRole('region', { name: 'Quiénes te acompañan.' });
  for (const [name, , id] of teamMembers) {
    assert.equal(await retreatTeam.getByRole('link', { name }).getAttribute('href'), '/equipo/#' + id);
  }
  await retreatTeam.getByRole('link', { name: 'Nicole Rosignoli Miranda' }).click();
  await page.waitForURL('**/equipo/#nicole');
  await page.locator('#nicole:target').getByRole('heading', { name: 'Nicole Rosignoli Miranda' }).waitFor();
  const teamIndex = page.getByRole('navigation', { name: 'Integrantes de SOMA' });
  for (const [name, shortName, id] of teamMembers) {
    await teamIndex.getByRole('link', { name: shortName, exact: true }).click();
    await page.waitForURL('**/equipo/#' + id);
    const profile = page.locator('#' + id + ':target');
    await profile.getByRole('heading', { name }).waitFor();
    const email = shortName.split(' ')[0].toLowerCase() + '@soma-consciente.com';
    assert.equal(await profile.getByRole('link', { name: 'Correo electrónico de ' + shortName }).getAttribute('href'), 'mailto:' + email);
    const whatsapp = profile.getByRole('link', { name: 'WhatsApp con ' + shortName });
    const whatsappLinks = {
      nicole: 'https://wa.me/34621076042',
      yanina: await page.getByRole('contentinfo').getByRole('link', { name: 'WhatsApp con Yanina' }).getAttribute('href'),
      jasper: 'https://wa.me/543536569598',
    };
    if (whatsappLinks[id]) assert.equal(await whatsapp.getAttribute('href'), whatsappLinks[id]);
    else assert.equal(await whatsapp.count(), 0);
  }
  const teamRetreat = page.getByRole('link', { name: 'Conocé el retiro' });
  await verifyHeaderCta();
  await verifyRetreatCta(teamRetreat, 'details', 'team_footer', januaryEdition);
  await teamRetreat.click();
  await page.waitForURL('**/encuentros/retiro-enero-2027/');

  await page.goto(HOST+BASE+'/enfoque/');
  const content = page.locator('main');
  await content.getByRole('link', { name: 'Ir a la Biblioteca' }).click();
  await page.waitForURL('**/biblioteca/');
  await content.getByRole('link', { name: 'Leer práctica: Una pausa de presencia', exact: true }).click();
  await page.waitForURL('**/biblioteca/pausa-de-presencia/');
  await content.getByRole('heading', { name: 'Detenerse' }).waitFor();
  await content.getByRole('link', { name: 'Volver a la Biblioteca' }).click();
  await page.waitForURL('**/biblioteca/');

  await page.goto(HOST+BASE+'/nucleo/');
  await content.getByRole('link', { name: 'Conocer al equipo' }).click();
  await page.waitForURL('**/equipo/');
  await content.getByRole('heading', { name: 'Nicole Rosignoli Miranda' }).waitFor();
  await content.getByRole('link', { name: 'Descubrir el Núcleo' }).click();
  await content.getByRole('link', { name: 'Conocer las Aulas' }).click();
  await page.waitForURL('**/aulas/');
  await content.getByRole('link', { name: 'Ir a la Biblioteca' }).waitFor();
  await checkWaitlistTracking(page, HOST+BASE, {
    required: process.env.REQUIRE_WAITLIST_TRACKING === 'true',
  });

  const inbox = await browser.newPage({ viewport: { width: 1080, height: 780 } });
  const loadedViews = [];
  const now = Math.floor(Date.now() / 1000);
  await inbox.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (url.pathname === '/api/whatsapp/messages') {
      loadedViews.push('whatsapp');
      return route.fulfill({ json: {
        messages: [{ wa_message_id: 'wamid.preview', from_wa_id: '5491123456789', wa_timestamp: now, text_body: 'Hola, ¿cómo están?', reply_until: now + 3600 }],
        replies: [], replies_enabled: true,
      } });
    }
    if (url.pathname === '/api/retreat-requests') {
      const kind = url.searchParams.get('kind');
      loadedViews.push(kind);
      return route.fulfill({ json: { requests: kind === 'circle' ? [{
        reference: 'SOMA-222233334444', name: 'Noa Pérez', offering: 'circulos', payment_plan: null,
        rebates: [], channel: 'email', contact: 'circle-test@example.com', whatsapp_received: 0,
      }] : [{
        reference: 'SOMA-111122223333', name: 'Ana García', offering: 'encuentro-enero', payment_plan: '2_payments',
        rebates: ['own_tent'], channel: 'whatsapp', contact: '+5491123456789', whatsapp_received: 1,
      }] } });
    }
    return route.continue();
  });
  await inbox.goto(HOST + BASE + '/mensajes/');
  const whatsappTab = inbox.getByRole('tab', { name: 'WhatsApp' });
  const requestsTab = inbox.getByRole('tab', { name: 'Solicitudes' });
  const draft = inbox.getByRole('textbox', { name: 'Responder' });
  await draft.fill('Borrador de prueba');
  assert.deepEqual(loadedViews, ['whatsapp']);
  await whatsappTab.focus();
  await whatsappTab.press('ArrowRight');
  await inbox.waitForURL('**/mensajes/#solicitudes');
  await inbox.getByRole('heading', { name: 'Ana García' }).waitFor();
  assert.equal(await inbox.locator('#inbox-whatsapp').isHidden(), true);
  assert.equal(await requestsTab.getAttribute('aria-selected'), 'true');
  await inbox.getByText('Mensaje de WhatsApp recibido').waitFor();
  const whatsappMessage = new URL(await inbox.getByRole('link', { name: 'Escribir por WhatsApp' }).getAttribute('href'));
  const whatsappText = whatsappMessage.searchParams.get('text');
  for (const text of ['Ana García', '23 y 24 de enero', 'SOMA-111122223333']) assert.ok(whatsappText.includes(text));
  await whatsappTab.click();
  assert.equal(await draft.inputValue(), 'Borrador de prueba');

  await requestsTab.click();
  await inbox.getByRole('tab', { name: 'Círculos online' }).click();
  await inbox.waitForURL('**/mensajes/#solicitudes-circulos');
  await inbox.getByRole('heading', { name: 'Noa Pérez' }).waitFor();
  assert.equal(await inbox.locator('#inbox-retreat').isHidden(), true);
  const email = new URL(await inbox.getByRole('link', { name: 'Enviar correo' }).getAttribute('href'));
  assert.equal(email.protocol, 'mailto:');
  assert.equal(email.pathname, 'circle-test@example.com');
  assert.equal(email.searchParams.get('subject'), 'Círculo de integración online · SOMA-222233334444');
  assert.match(email.searchParams.get('body'), /Noa Pérez[\s\S]+horarios[\s\S]+SOMA-222233334444/);
  assert.deepEqual(loadedViews, ['whatsapp', 'retreat', 'circle']);

  await inbox.setViewportSize({ width: 320, height: 650 });
  loadedViews.length = 0;
  await inbox.reload();
  await inbox.getByRole('heading', { name: 'Noa Pérez' }).waitFor();
  assert.deepEqual(loadedViews, ['circle']);
  assert.equal(await inbox.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await inbox.getByRole('button', { name: 'Actualizar', exact: true }).click();
  await inbox.waitForFunction(() => !document.querySelector('#inbox-circle [data-request-refresh]').disabled);
  assert.deepEqual(loadedViews, ['circle', 'circle']);
  await inbox.close();
  console.log('Verified separate inbox views, keyboard navigation, mobile layout, and prepared follow-up drafts.');
} catch(e){
  errors.push('Test execution failed: '+(e?.stack||String(e)));
} finally {
  if(browser) await browser.close().catch(()=>{});
  // Stop Astro and close its output pipes so the CI job can exit.
  server.kill('SIGKILL');
  server.stdout?.destroy();
  server.stderr?.destroy();
}
if(errors.length){
  console.error('RESPONSIVE AUDIT FAILED ('+errors.length+' issues):\n'+errors.join('\n'));
  process.exitCode=1;
  process.exit(1);
}else{
  console.log('Responsive audit PASSED: '+(widths.length*paths.length)+' page/viewport combinations.');
  process.exit(0);
}
