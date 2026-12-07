import { STORAGE_KEY } from '../js/config.js';
import { runSmokeSuite } from './smoke-common.mjs';

async function advance(page, seconds) {
  await page.evaluate(async (elapsed) => {
    const { update } = await import(new URL('js/state.js', document.baseURI).href);
    update(window.__app.game, elapsed);
  }, seconds);
  await page.waitForTimeout(60);
}

async function measuredSpeed(page) {
  return page.evaluate(async () => {
    const started = performance.now();
    const simulated = window.__app.game.time;
    await new Promise((resolve) => setTimeout(resolve, 450));
    return (window.__app.game.time - simulated) / ((performance.now() - started) / 1000);
  });
}

await runSmokeSuite({
  expectedTitle: 'Defend the System',
  storageKey: STORAGE_KEY,
  keyHelpCount: 4,
  viewports: [[1440, 900], [1025, 768], [1024, 768], [761, 900], [760, 900], [621, 900], [620, 900], [390, 844], [320, 568], [320, 256], [256, 320]],
  targetSelector: 'button, footer label, select, summary',
  onPlay: async ({ page, check }) => {
    await page.locator('#menu').click();
    await page.locator('#mission-select').selectOption('m3');
    check('mission selection explains the chosen exercise', (await page.locator('#mission-detail').innerText()).includes('依存'));
    await page.locator('#overlay [data-action="toggleLang"]').click();
    check('menu language switch keeps the selected mission',
      (await page.locator('html').getAttribute('lang')) === 'en' &&
      (await page.locator('#mission-select').inputValue()) === 'm3' &&
      (await page.locator('#mission-detail').innerText()).includes('dependencies'));
    await page.locator('#overlay [data-action="toggleLang"]').click();
    await page.locator('#overlay [data-action="start"]').click();
    check('selected mission starts', await page.evaluate(() => window.__app.game.missionId === 'm3'));
    await page.locator('#menu').click();
    await page.locator('#mission-select').selectOption('m1');
    await page.locator('#overlay [data-action="start"]').click();

    await page.locator('#place-defense').focus();
    await page.keyboard.press('Enter');
    check('keyboard places a defense at the selected stage', await page.evaluate(() =>
      window.__app.game.defenses.some((defense) => defense.id === 'pushProtection' && defense.stage === 'push')));
    await page.locator('[data-operation="upgrade"]').click();
    check('defense upgrade consumes budget and changes level', await page.evaluate(() =>
      window.__app.game.defenses[0].level === 2 && window.__app.game.budget === 7));
    await page.locator('[data-operation="sell"]').click();
    check('selling a defense returns part of its cost', await page.evaluate(() =>
      window.__app.game.defenses.length === 0 && window.__app.game.budget === 9));
    await page.locator('#stage-select').selectOption('main');
    await page.locator('#place-defense').click();
    check('invalid placement reports its reason', (await page.locator('#action-feedback').innerText()).includes('配置できません'));
    await page.locator('#stage-select').selectOption('push');
    await page.locator('#place-defense').click();
    await page.locator('#board').focus();
    await page.keyboard.press('s');
    await page.waitForFunction(() => document.querySelector('#speed').getAttribute('aria-pressed') === 'true');
    check('keyboard enables double speed', await page.evaluate(() => window.__app.ui.speed === 2));
    const fastRate = await measuredSpeed(page);
    await page.keyboard.press('s');
    const normalRate = await measuredSpeed(page);
    check('double speed advances time faster than normal', normalRate > 0.3 && fastRate > normalRate * 1.3);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    check('a hidden tab pauses the simulation', await page.evaluate(() => window.__app.ui.paused));
    await page.evaluate(() => { delete document.hidden; });
    await page.keyboard.press('p');

    await advance(page, 16);
    const heldId = await page.evaluate(() => window.__app.game.jobs.find((job) => job.holdReason === 'holdSecret')?.id);
    check('a held secret explains why it was stopped', Boolean(heldId) && (await page.locator('#response-list').innerText()).includes('プッシュ前'));
    const repair = page.locator(`[data-operation="repair"][data-id="${heldId}"]`);
    await repair.focus();
    await page.keyboard.press('Enter');
    check('keyboard starts repair and retains a useful focus target', await page.evaluate((id) =>
      window.__app.game.jobs.find((job) => job.id === id)?.state === 'repairing' &&
      document.activeElement?.id === 'response-heading', heldId));
    await advance(page, 18);
    check('repaired change is rechecked and rebuilt', await page.evaluate((id) => {
      const entries = window.__app.game.timeline;
      return entries.some((entry) => entry.key === 'eventRecheck' && entry.vars.id === id) &&
        entries.some((entry) => entry.key === 'eventRebuild' && entry.vars.id === id);
    }, heldId));

    for (let iteration = 0; iteration < 16; iteration++) {
      while (await page.locator('#response-list [data-operation="repair"]').count()) {
        await page.locator('#response-list [data-operation="repair"]').first().click();
      }
      if (await page.evaluate(() => window.__app.game.status === 'over')) break;
      await advance(page, 7);
    }
    check('a complete browser playthrough wins with safe shipments', await page.evaluate(() => {
      const result = window.__app.ui.lastResult;
      return result?.reason === 'victory' && result.shipped >= result.goal && result.score > 0;
    }));
    check('result shows outcome, score, counts, and chronological events',
      (await page.locator('#overlay .result-stats > div').count()) === 3 &&
      (await page.locator('#overlay .timeline li').count()) > 10 &&
      (await page.locator('#overlay .result').innerText()).includes('スコア'));
    await page.locator('#overlay [data-action="toggleLang"]').click();
    check('results and their event timeline switch to English',
      (await page.locator('html').getAttribute('lang')) === 'en' &&
      (await page.locator('#overlay h2').innerText()) === 'Mission results' &&
      (await page.locator('#overlay .timeline').innerText()).includes('Safely shipped'));
    await page.locator('#overlay [data-action="toggleLang"]').click();
    await page.locator('#overlay [data-action="start"]').click();
    check('retry starts the same mission', await page.evaluate(() =>
      window.__app.game.status === 'playing' && window.__app.game.missionId === 'm1'));
    await page.locator('#place-defense').click();
    await advance(page, 15);
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.scrollTo(0, 0));
    check('published resources use only the site origin', await page.evaluate(() =>
      performance.getEntriesByType('resource').every((entry) => new URL(entry.name).origin === location.origin)));
  },
  onAfterViewports: async ({ page, browser, seededUrl, openPage, check }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const before = await page.locator('#defense-description').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    const after = await page.locator('#defense-description').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
    check('200% text resizing keeps controls and route readable', after >= before * 1.99 &&
      await page.locator('#stage-index').isVisible() && await page.locator('#place-defense').isVisible() &&
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.setViewportSize({ width: 320, height: 568 });
    check('200% text also reflows at 320px', await page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth));
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });

    const touch = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const touchPage = await openPage(touch, seededUrl);
    await touchPage.locator('#overlay [data-action="start"]').tap();
    check('mobile places response and defense controls before activity', await touchPage.evaluate(() => {
      const top = (selector) => document.querySelector(selector).getBoundingClientRect().top;
      return top('.board-panel') < top('.response-panel') && top('.response-panel') < top('.defense-panel') &&
        top('.defense-panel') < top('.activity-panel');
    }));
    const board = await touchPage.locator('#board').boundingBox();
    await touchPage.locator('#board').tap({ position: { x: board.width * 225 / 360, y: board.height * 54 / 320 } });
    check('touching the diagram selects its stage', (await touchPage.locator('#stage-select').inputValue()) === 'branch');
    await touchPage.locator('#board').tap({ position: { x: board.width * 135 / 360, y: board.height * 54 / 320 } });
    await touchPage.locator('#place-defense').tap();
    await advance(touchPage, 16);
    await touchPage.locator('#response-list [data-operation="repair"]').first().tap();
    check('touch can place a defense and repair a held change', await touchPage.evaluate(() =>
      window.__app.game.defenses.some((defense) => defense.id === 'pushProtection') &&
      window.__app.game.jobs.some((job) => job.type === 'secret' && job.state === 'repairing')));
    await touchPage.setViewportSize({ width: 320, height: 256 });
    await touchPage.locator('#menu').tap();
    await touchPage.locator('#mission-select').selectOption('m2');
    await touchPage.locator('#overlay [data-action="start"]').tap();
    check('short landscape viewport can select and start a mission', await touchPage.evaluate(() =>
      window.__app.game.missionId === 'm2' && window.__app.game.status === 'playing' &&
      document.documentElement.scrollWidth <= window.innerWidth));
    await touch.close();
  },
  onStorageChecks: async ({ browser, baseUrl, openPage, check }) => {
    const blockedSave = await browser.newContext();
    await blockedSave.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError'); };
    });
    const page = await openPage(blockedSave, baseUrl);
    await page.locator('#overlay [data-action="start"]').click();
    await page.locator('#place-defense').click();
    check('failed saves are announced without interrupting play',
      (await page.locator('#storage-warning').isVisible()) &&
      (await page.locator('#storage-warning').innerText()).includes('保存できませんでした') &&
      (await page.evaluate(() => window.__app.game.status === 'playing')));
    await blockedSave.close();
  },
});
