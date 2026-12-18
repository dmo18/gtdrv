// Radio station picker (D 2026-12-18: "When you click the radio button you
// should get the option of picking your station or turning it off"). In the
// running game, with a real pointer: MORE, then RADIO opens the picker; it
// lists every station and Radio off; a tap on a station tunes it in and
// closes the picker; RADIO again and Radio off turns it off; the game keeps
// running while it is open; every button is 44 px or more, inside the screen
// and not overlapping at 844x390 and 690x280.
// Run: npm run seen -- radiopick
export const item = 'radiopick';
const MIN_TARGET = 44;

export async function run(h) {
  const page = h.page;
  const tick = (n = 6) => h.steps(n, 2);
  const center = (label) => page.evaluate((label) => {
    const b = [...document.querySelectorAll('.rw-touch .rw-btn')].find((e) => e.getAttribute('aria-label') === label);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, label);
  const press = async (label) => {
    const b = await center(label);
    if (!b) return false;
    await page.mouse.click(b.x, b.y);
    await page.waitForTimeout(300);
    await tick(10);
    return true;
  };
  const state = () => page.evaluate(() => {
    const g = window.__rw;
    const el = document.querySelector('.rw-radiopick');
    return { open: g.radio.pickerOpen, shown: !!el && el.classList.contains('rw-on'), station: g.radio.station, time: g.time, mode: g.player.mode,
      buttons: el ? el.querySelectorAll('button[data-station]').length : 0 };
  });
  const targets = () => page.evaluate(() => {
    const bs = [...document.querySelectorAll('.rw-radiopick.rw-on button')].map((e) => e.getBoundingClientRect());
    let min = 1e9, inside = true, overlap = false;
    for (let i = 0; i < bs.length; i++) {
      const r = bs[i];
      min = Math.min(min, r.width, r.height);
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) inside = false;
      for (let j = i + 1; j < bs.length; j++) {
        const q = bs[j];
        if (r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) overlap = true;
      }
    }
    return { n: bs.length, min: Math.round(min), inside, overlap };
  });

  await h.steps(60, 10);
  await page.evaluate(() => window.__rw.radio.setStation('steel'));
  await press('More controls');
  const opened = await press('Radio: choose a station');
  const s1 = await state();
  const t0 = s1.time;
  await h.steps(30, 10);
  const ranBehind = (await state()).time - t0;
  await h.shot('open');
  const big = await targets();
  await page.setViewportSize({ width: 690, height: 280 });
  await page.waitForTimeout(150);
  await tick(4);
  const small = await targets();
  await h.shot('open-690x280');
  await page.setViewportSize({ width: h.size[0], height: h.size[1] });
  await page.waitForTimeout(150);
  await tick(4);
  await page.click('.rw-radiopick button[data-station="riddim"]');
  await tick(6);
  const s2 = await state();
  await press('Radio: choose a station');
  await page.click('.rw-radiopick button[data-station="off"]');
  await tick(6);
  const s3 = await state();
  const numbers = {
    inCar: s1.mode === 'car' ? 1 : 0, opened: opened && s1.open && s1.shown ? 1 : 0, buttons: s1.buttons, gameSecondsWhileOpen: +ranBehind.toFixed(2),
    pickedRiddim: s2.station === 'riddim' ? 1 : 0, closedAfterPick: s2.open ? 0 : 1, turnedOff: s3.station === 'off' && !s3.open ? 1 : 0,
    minTarget: Math.min(big.min, small.min), inside: big.inside && small.inside ? 1 : 0, overlap: big.overlap || small.overlap ? 1 : 0,
  };
  const pass = numbers.opened === 1 && numbers.buttons === 7 && ranBehind > 0.3 && s2.station === 'riddim' && numbers.closedAfterPick === 1
    && s3.station === 'off' && !s3.open && numbers.minTarget >= MIN_TARGET && numbers.inside === 1 && numbers.overlap === 0;
  return { numbers, pass };
}
