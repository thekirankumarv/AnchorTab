import { test } from 'node:test';
import assert from 'node:assert/strict';
import { focusTotal, focusLeft, focusAdvance, focusClock, bookmarkFrom, sortStates, isClosed, isWorkspaceSlug, parseIssue, watchLeft, keepWatching, DEFAULT_ENGINES, engineError, widgetDims, sizeClass, resizeWidget, hourLabel, nextHours, clockEntries, applyPreset, placeOptions, weatherInfo, zoneLabel, zoneOffset, offsetLabel, widgetVisible, siteName, ridgePath, mix, parseSettings, DEFAULTS, scheduledMode, activeMode, chooseMode, normalizeUrl, resolveQuery, matchLinks, anchorFor, dayKey, skyAt, peelFold, peelEnd, flapTime } from '../src/core.js';

test('parseSettings falls back to defaults on bad input', () => {
  assert.deepEqual(parseSettings(null), DEFAULTS);
  assert.deepEqual(parseSettings('{oops'), DEFAULTS);
  assert.deepEqual(parseSettings('"str"'), DEFAULTS);
});

test('parseSettings merges saved values over defaults', () => {
  const s = parseSettings(JSON.stringify({ v: 4, hour12: false, links: 'bad', scene: 'sky' }));
  assert.equal(s.hour12, false);
  assert.equal(parseSettings(JSON.stringify({ hour12: false })).hour12, true);
  assert.equal(s.scene, 'ridges');
  assert.deepEqual(s.links, DEFAULTS.links);
});

test('parseSettings moves old single link list into work mode', () => {
  const old = [{ name: 'A', url: 'https://a.com' }];
  const s = parseSettings(JSON.stringify({ links: old, mode: 'nope' }));
  assert.deepEqual(s.links.work, old);
  assert.deepEqual(s.links.chill, DEFAULTS.links.chill);
  assert.equal(s.mode, 'auto');
});

const wed = (h, m = 0) => new Date(2026, 11, 9, h, m);

test('scheduledMode follows work hours and days', () => {
  assert.equal(scheduledMode(DEFAULTS, wed(9)), 'work');
  assert.equal(scheduledMode(DEFAULTS, wed(17, 59)), 'work');
  assert.equal(scheduledMode(DEFAULTS, wed(18)), 'chill');
  assert.equal(scheduledMode(DEFAULTS, wed(8, 59)), 'chill');
  assert.equal(scheduledMode(DEFAULTS, new Date(2026, 11, 12, 11)), 'chill');
  const night = { ...DEFAULTS, workStart: '22:00', workEnd: '06:00' };
  assert.equal(scheduledMode(night, wed(23)), 'work');
  assert.equal(scheduledMode(night, wed(3)), 'work');
  assert.equal(scheduledMode(night, wed(12)), 'chill');
});

test('manual choice in auto lasts until the schedule flips', () => {
  const s = chooseMode(DEFAULTS, 'chill', wed(10));
  assert.equal(s.mode, 'auto');
  assert.equal(activeMode(s, wed(10)), 'chill');
  assert.equal(activeMode(s, wed(17, 59)), 'chill');
  assert.equal(activeMode(s, wed(19)), 'chill');
  assert.equal(activeMode(s, new Date(2026, 11, 10, 9)), 'work');
  const evening = chooseMode(DEFAULTS, 'work', wed(20));
  assert.equal(activeMode(evening, wed(23)), 'work');
  assert.equal(activeMode(evening, new Date(2026, 11, 10, 9)), 'work');
  assert.equal(activeMode(evening, new Date(2026, 11, 10, 18, 30)), 'chill');
  const never = chooseMode({ ...DEFAULTS, workDays: [] }, 'work', wed(10));
  assert.equal(activeMode(JSON.parse(JSON.stringify(never)), new Date(2027, 0, 1)), 'work');
  assert.equal(chooseMode(s, 'work', wed(11)).override, null);
});

test('fixed mode ignores the schedule', () => {
  const s = chooseMode({ ...DEFAULTS, mode: 'work' }, 'chill', wed(10));
  assert.equal(s.mode, 'chill');
  assert.equal(activeMode(s, wed(10)), 'chill');
});

test('parseSettings does not share default links by reference', () => {
  parseSettings(null).links.work.push({ name: 'x', url: 'y' });
  assert.equal(DEFAULTS.links.work.length, 8);
});

test('normalizeUrl detects addresses', () => {
  assert.equal(normalizeUrl('github.com'), 'https://github.com');
  assert.equal(normalizeUrl('news.ycombinator.com/item?id=1'), 'https://news.ycombinator.com/item?id=1');
  assert.equal(normalizeUrl('localhost:3000'), 'http://localhost:3000');
  assert.equal(normalizeUrl('192.168.1.1'), 'http://192.168.1.1');
  assert.equal(normalizeUrl('https://a.b/c'), 'https://a.b/c');
  assert.equal(normalizeUrl('chrome://extensions'), 'chrome://extensions');
});

test('normalizeUrl rejects plain text', () => {
  assert.equal(normalizeUrl('hello world'), null);
  assert.equal(normalizeUrl('react'), null);
  assert.equal(normalizeUrl('node.js tutorial'), null);
  assert.equal(normalizeUrl('3.14'), null);
});

test('resolveQuery handles bangs, urls and searches', () => {
  assert.equal(resolveQuery('  '), null);
  assert.deepEqual(resolveQuery('!yt lofi beats'), {
    kind: 'engine',
    engine: 'YouTube',
    url: 'https://www.youtube.com/results?search_query=lofi%20beats',
  });
  assert.equal(resolveQuery('!C hi').engine, 'Claude');
  assert.deepEqual(resolveQuery('!p hi'), { kind: 'search', text: '!p hi' });
  const mine = [{ key: 'np', name: 'npm', url: 'https://www.npmjs.com/search?q=%s' }];
  assert.equal(resolveQuery('!np react', mine).url, 'https://www.npmjs.com/search?q=react');
  assert.equal(resolveQuery('!yt x', mine).kind, 'search');
  assert.deepEqual(resolveQuery('!zz hi'), { kind: 'search', text: '!zz hi' });
  assert.deepEqual(resolveQuery('!yt'), { kind: 'engine', engine: 'YouTube', url: 'https://www.youtube.com' });
  assert.equal(resolveQuery('lofi beats !yt').url, 'https://www.youtube.com/results?search_query=lofi%20beats');
  assert.equal(resolveQuery('how to cook !c').engine, 'Claude');
  assert.deepEqual(resolveQuery('email me!'), { kind: 'search', text: 'email me!' });
  assert.deepEqual(resolveQuery('hi !zz'), { kind: 'search', text: 'hi !zz' });
  assert.deepEqual(resolveQuery('github.com'), { kind: 'url', url: 'https://github.com' });
  assert.deepEqual(resolveQuery('weather today'), { kind: 'search', text: 'weather today' });
});

test('matchLinks matches name or host', () => {
  const links = [{ name: 'Mail', url: 'https://mail.google.com' }, { name: 'Code', url: 'https://github.com' }];
  assert.deepEqual(matchLinks(links, 'git').map((l) => l.name), ['Code']);
  assert.deepEqual(matchLinks(links, 'MA').map((l) => l.name), ['Mail']);
  assert.deepEqual(matchLinks(links, 'google'), []);
  assert.deepEqual(matchLinks(links, 'com'), []);
  assert.deepEqual(matchLinks(links, '!g x'), []);
  assert.deepEqual(matchLinks(links, ''), []);
});

test('anchorFor only returns today\'s anchor', () => {
  const today = new Date(2026, 11, 9, 10);
  const stored = { text: 'Ship it', day: dayKey(today), done: false };
  assert.equal(anchorFor(stored, today), stored);
  assert.equal(anchorFor(stored, new Date(2026, 11, 10, 1)), null);
  assert.equal(anchorFor({ ...stored, text: '' }, today), null);
  assert.equal(anchorFor(null, today), null);
});

test('skyAt returns valid colors and sun arc', () => {
  for (let m = -60; m < 1500; m += 7) {
    const s = skyAt(m);
    for (const c of [s.top, s.glow, s.sea]) assert.match(c, /^#[0-9a-f]{6}$/);
    assert.ok(s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1);
    assert.ok(s.stars >= 0 && s.stars <= 1);
  }
  assert.equal(skyAt(720).body, 'sun');
  assert.equal(skyAt(0).body, 'moon');
  assert.equal(skyAt(0).stars, 1);
  assert.equal(skyAt(720).stars, 0);
  assert.ok(skyAt(750).y > 0.95);
  assert.equal(skyAt(480).top, '#2f5878');
});

test('ridgePath is deterministic and stays inside the box', () => {
  for (const smooth of [false, true]) {
    const d = ridgePath(3, { base: 0.2, amp: 0.5, smooth });
    assert.equal(d, ridgePath(3, { base: 0.2, amp: 0.5, smooth }));
    assert.notEqual(d, ridgePath(4, { base: 0.2, amp: 0.5, smooth }));
    assert.match(d, /^M0,800 L.* L2400,800 Z$/);
    const ys = [...d.matchAll(/L\d+,(\d+)/g)].map((m) => Number(m[1]));
    assert.ok(Math.min(...ys) >= 800 - 0.7 * 800 - 1 && Math.max(...ys) <= 800);
  }
});

test('mix blends hex colors', () => {
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(mix('#102030', '#102030', 0.3), '#102030');
});

test('old untouched default links are replaced, edited ones kept', () => {
  const oldWork = ['https://mail.google.com', 'https://calendar.google.com', 'https://docs.google.com', 'https://github.com'].map((url) => ({ name: 'x', url }));
  const mine = [{ name: 'Mine', url: 'https://mine.dev' }];
  const s = parseSettings(JSON.stringify({ v: 2, hour12: false, links: { work: oldWork, chill: mine } }));
  assert.deepEqual(s.links.work, DEFAULTS.links.work);
  assert.deepEqual(s.links.chill, mine);
  assert.equal(s.hour12, false);
  assert.equal(s.v, 4);
});

test('siteName picks a short brand name', () => {
  assert.equal(siteName('Inbox (12) - me@x.com - Gmail', 'https://mail.google.com/mail/u/0'), 'Gmail');
  assert.equal(siteName('Dashboard – Vercel', 'https://vercel.com/dashboard'), 'Vercel');
  assert.equal(siteName('YouTube', 'https://www.youtube.com/'), 'YouTube');
  assert.equal(siteName('A very long article title that keeps going and going', 'https://news.example.com/a'), 'Example');
  assert.equal(siteName('', 'https://linear.app/team'), 'Linear');
});

test('widgets are validated and clamped', () => {
  const s = parseSettings(JSON.stringify({ v: 3, widgets: [
    { id: 'a', type: 'todo', x: 2, y: -1, size: 'xl', show: 'nope', data: null },
    { id: 'b', type: 'bogus' },
  ] }));
  assert.equal(s.widgets.length, 1);
  assert.deepEqual(s.widgets[0], { id: 'a', type: 'todo', x: 1, y: 0, size: 'm', w: undefined, h: undefined, show: 'both', data: {} });
  assert.ok(parseSettings(null).widgets.length >= 4);
});

test('widgetVisible respects mode', () => {
  assert.ok(widgetVisible({ show: 'both' }, 'chill'));
  assert.ok(widgetVisible({ show: 'work' }, 'work'));
  assert.ok(!widgetVisible({ show: 'work' }, 'chill'));
});

test('weatherInfo maps WMO codes', () => {
  assert.equal(weatherInfo(0).label, 'Clear');
  assert.equal(weatherInfo(63).label, 'Rain');
  assert.equal(weatherInfo(96).icon, '⛈️');
  assert.equal(weatherInfo(1234).label, 'Unknown');
  assert.equal(weatherInfo(0, false).icon, '🌙');
  assert.equal(weatherInfo(1, false).label, 'Mostly clear');
  assert.equal(weatherInfo(2, false).icon, '☁️');
  assert.equal(weatherInfo(63, false).icon, '🌧️');
});

test('time zone helpers', () => {
  assert.equal(zoneLabel('America/New_York'), 'New York');
  assert.equal(zoneLabel('UTC'), 'UTC');
  const jan = new Date(Date.UTC(2026, 0, 15, 12));
  assert.equal(zoneOffset('Asia/Kolkata', jan), 330);
  assert.equal(zoneOffset('America/New_York', jan), -300);
  assert.equal(zoneOffset('UTC', jan), 0);
  assert.equal(offsetLabel(0), 'Same time');
  assert.equal(offsetLabel(330), '+5h 30m');
  assert.equal(offsetLabel(-630), '−10h 30m');
  assert.equal(offsetLabel(-30), '−30m');
  assert.equal(offsetLabel(120), '+2h');
});

test('placeOptions labels and dedupes places', () => {
  const r = [
    { name: 'Mangaluru', admin1: 'Karnataka', country: 'India', latitude: 12.9, longitude: 74.8 },
    { name: 'Mangaluru', admin1: 'Karnataka', country: 'India', latitude: 12.8, longitude: 74.9 },
    { name: 'Mangalūru', admin1: 'Karnataka', country: 'India', latitude: 12.7, longitude: 74.7 },
    { name: 'Mangalore', admin1: 'Tasmania', country: 'Australia', latitude: -42.6, longitude: 147.2 },
    { name: 'Nowhere', latitude: 1, longitude: 2 },
  ];
  assert.deepEqual(placeOptions(r).map((p) => `${p.name} (${p.region})`), [
    'Mangaluru (Karnataka, India)', 'Mangalore (Tasmania, Australia)', 'Nowhere ()',
  ]);
  assert.equal(placeOptions(r)[0].lat, 12.9);
  assert.deepEqual(placeOptions(undefined), []);
});

test('applyPreset applies once and keeps to-do and notes content', () => {
  const base = parseSettings(null);
  base.widgets.find((w) => w.type === 'todo').data = { items: [{ id: 'a', text: 'Keep me', done: false }] };
  const preset = { id: 'p1', settings: { workEnd: '22:00', widgets: [
    { id: 't', type: 'todo', x: 0, y: 0, size: 'l', show: 'work', data: { items: [] } },
    { id: 'c', type: 'clocks', x: 1, y: 0, size: 'm', show: 'work', data: { zones: ['America/Toronto'] } },
  ] } };
  const next = applyPreset(base, preset);
  assert.equal(next.workEnd, '22:00');
  assert.equal(next.presetApplied, 'p1');
  assert.equal(next.widgets.length, 2);
  assert.equal(next.widgets[0].data.items[0].text, 'Keep me');
  assert.deepEqual(next.widgets[1].data.zones, ['America/Toronto']);
  assert.deepEqual(next.links, base.links);
  assert.equal(applyPreset(next, preset), null);
  assert.equal(applyPreset(base, null), null);
});

test('clockEntries accepts old zone strings and named entries', () => {
  assert.deepEqual(clockEntries(['America/Toronto', { zone: 'Asia/Kolkata', name: 'Mangaluru' }, null]), [
    { zone: 'America/Toronto', name: 'Toronto' },
    { zone: 'Asia/Kolkata', name: 'Mangaluru' },
  ]);
  assert.deepEqual(clockEntries(undefined), []);
});

test('hourLabel formats local forecast hours', () => {
  assert.equal(hourLabel('2026-12-09T00:00', true), '12am');
  assert.equal(hourLabel('2026-12-09T13:00', true), '1pm');
  assert.equal(hourLabel('2026-12-09T12:00', true), '12pm');
  assert.equal(hourLabel('2026-12-09T07:00', false), '07:00');
});

test('nextHours starts after the current time', () => {
  const data = {
    current: { time: '2026-12-09T22:15' },
    hourly: {
      time: ['2026-12-09T21:00', '2026-12-09T22:00', '2026-12-09T23:00', '2026-12-10T00:00', '2026-12-10T01:00'],
      temperature_2m: [27, 26, 25, 24, 23],
      weather_code: [0, 0, 1, 2, 3],
      is_day: [0, 0, 0, 0, 0],
    },
  };
  assert.deepEqual(nextHours(data, 2), [
    { time: '2026-12-09T23:00', temp: 25, code: 1, isDay: false },
    { time: '2026-12-10T00:00', temp: 24, code: 2, isDay: false },
  ]);
  assert.equal(nextHours(data, 10).length, 3);
  assert.deepEqual(nextHours({}, 3), []);
});

test('resizeWidget clamps size and keeps the top-left corner still', () => {
  const w = { x: 0.5, y: 0.5, size: 'm' };
  assert.deepEqual(widgetDims(w), [344, 232]);
  const r = resizeWidget(w, 500, 300, 1400, 650);
  assert.equal(r.w, 500);
  assert.equal(r.h, 300);
  assert.equal(Math.round((1400 - 500) * r.x), Math.round((1400 - 344) * 0.5));
  assert.equal(Math.round((650 - 300) * r.y), Math.round((650 - 232) * 0.5));
  assert.equal(r.size, 'm');
  const tiny = resizeWidget(w, 10, 10, 1400, 650);
  assert.deepEqual([tiny.w, tiny.h, tiny.size], [170, 150, 's']);
  const edge = resizeWidget({ x: 1, y: 0, size: 'm' }, 500, 300, 1400, 650);
  assert.deepEqual([edge.w, edge.h, edge.x], [500, 300, 1]);
  const huge = resizeWidget(w, 5000, 5000, 1400, 650);
  assert.deepEqual([huge.w, huge.h], [760, 640]);
  assert.equal(sizeClass(400, 360), 'l');
});

test('default shortcuts start with Google, YouTube, GitHub, Claude', () => {
  assert.deepEqual(DEFAULT_ENGINES.map((e) => e.key), ['g', 'yt', 'gh', 'c', 'gpt', 'gm']);
  assert.deepEqual(parseSettings(null).engines, DEFAULT_ENGINES);
});

test('engineError validates custom shortcuts', () => {
  const ok = { key: 'np', name: 'npm', url: 'https://www.npmjs.com/search?q=%s' };
  assert.equal(engineError(ok, DEFAULT_ENGINES), '');
  assert.match(engineError({ ...ok, key: 'yt' }, DEFAULT_ENGINES), /already used/);
  assert.match(engineError({ ...ok, key: 'n p' }), /letters or numbers/);
  assert.match(engineError({ ...ok, name: ' ' }), /name/);
  assert.match(engineError({ ...ok, url: 'https://www.npmjs.com' }), /%s/);
  assert.match(engineError({ ...ok, url: 'javascript:alert(%s)' }), /%s/);
});

test('saved shortcuts are kept and invalid ones dropped', () => {
  const s = parseSettings(JSON.stringify({ v: 3, engines: [
    { key: 'g', name: 'Google', url: 'https://www.google.com/search?q=%s' },
    { key: 'g', name: 'Dup', url: 'https://x.com/?q=%s' },
    { key: 'bad', name: 'Bad', url: 'ftp://x/%s' },
  ] }));
  assert.deepEqual(s.engines.map((e) => e.name), ['Google']);
});

test('resolveQuery uses the chosen search tool for plain text', () => {
  assert.equal(resolveQuery('fix my css', DEFAULT_ENGINES, 'gpt').url, 'https://chatgpt.com/?q=fix%20my%20css');
  assert.equal(resolveQuery('github.com', DEFAULT_ENGINES, 'gpt').kind, 'url');
  assert.equal(resolveQuery('!yt lofi', DEFAULT_ENGINES, 'gpt').engine, 'YouTube');
  const gm = resolveQuery('plan a trip', DEFAULT_ENGINES, 'gm');
  assert.equal(gm.copy, 'plan a trip');
  assert.equal(resolveQuery('!gm hello').copy, 'hello');
  assert.equal(resolveQuery('hello', DEFAULT_ENGINES, 'nope').kind, 'search');
});

test('parseIssue accepts only an issue ID or an issue link', () => {
  assert.deepEqual(parseIssue(' eng-123 '), { id: 'ENG-123' });
  assert.deepEqual(parseIssue('https://linear.app/acme/issue/ENG-7/fix-login-redirect'), { workspace: 'acme', id: 'ENG-7', title: 'Fix login redirect' });
  assert.deepEqual(parseIssue('https://linear.app/acme-co/issue/ops-42?foo=1'), { workspace: 'acme-co', id: 'OPS-42', title: '' });
  assert.deepEqual(parseIssue('linear.app/acme/issue/ENG-9/caf%C3%A9-menu'), { workspace: 'acme', id: 'ENG-9', title: 'Café menu' });
  assert.equal(parseIssue('ENG-42 Fix login bug'), null);
  assert.equal(parseIssue('just words'), null);
  assert.equal(parseIssue('https://linear.app/acme'), null);
});

test('keep watching filters, sorts and labels', () => {
  const items = [
    { id: 'a', time: 100, duration: 600, at: 1 },
    { id: 'b', time: 590, duration: 600, at: 3 },
    { id: 'c', time: 3, duration: 600, at: 4 },
    { id: 'd', time: 200, duration: 30, at: 5 },
    { id: 'e', time: 300, duration: 7200, at: 2 },
  ];
  assert.deepEqual(keepWatching(items).map((v) => v.id), ['e', 'a']);
  assert.equal(watchLeft(100, 600), '8m left');
  assert.equal(watchLeft(300, 7200), '1h 55m left');
  assert.equal(watchLeft(590, 600), 'Almost done');
});

test('a bad saved Linear workspace is cleared so the next link fixes it', () => {
  const s = parseSettings(JSON.stringify({ v: 3, widgets: [
    { id: 'l', type: 'linear', x: 0, y: 0, size: 'm', show: 'work', data: { workspace: 'https', issues: [{ id: 'ENG-1', title: '', status: 'todo' }] } },
    { id: 'm', type: 'linear', x: 0, y: 0, size: 'm', show: 'work', data: { workspace: 'my-team', issues: [] } },
  ] }));
  assert.equal(s.widgets[0].data.workspace, undefined);
  assert.equal(s.widgets[0].data.issues.length, 1);
  assert.equal(s.widgets[1].data.workspace, 'my-team');
  assert.ok(isWorkspaceSlug('acme-co'));
  assert.ok(!isWorkspaceSlug('https'));
  assert.equal(parseIssue('https://linear.app/https/issue/ENG-1'), null);
});

test('Linear states sort like Linear and closed states are detected', () => {
  const states = [
    { name: 'Done', type: 'completed', position: 0 },
    { name: 'In Review', type: 'started', position: 2 },
    { name: 'Todo', type: 'unstarted', position: 0 },
    { name: 'In Progress', type: 'started', position: 1 },
    { name: 'Backlog', type: 'backlog', position: 0 },
    { name: 'Canceled', type: 'canceled', position: 0 },
  ];
  assert.deepEqual(sortStates(states).map((s) => s.name), ['Backlog', 'Todo', 'In Progress', 'In Review', 'Done', 'Canceled']);
  assert.ok(isClosed({ type: 'canceled' }));
  assert.ok(!isClosed({ type: 'started' }));
  assert.ok(!isClosed(undefined));
});

test('focus timer counts down, finishes into a break, and resets daily', () => {
  const start = { mins: 25, phase: 'focus', endsAt: 1000 + 25 * 60000, day: 'd1', count: 1 };
  assert.equal(focusLeft(start, 1000), 25 * 60000);
  assert.equal(focusClock(focusLeft(start, 1000 + 1500)), '24:59');
  const done = focusAdvance(start, start.endsAt, 'd1');
  assert.deepEqual([done.phase, done.count, done.endsAt], ['break', 2, null]);
  assert.equal(focusLeft(done, 0), 5 * 60000);
  assert.equal(focusTotal({ mins: 50, phase: 'break' }), 10 * 60000);
  assert.equal(focusLeft({ left: 4000 }, 99), 4000);
  assert.equal(focusAdvance(done, 0, 'd2').count, 0);
  assert.equal(focusAdvance({ ...start, day: 'd0' }, start.endsAt, 'd1').count, 1);
});

test('focus timer is always a small square', () => {
  assert.deepEqual(widgetDims({ type: 'focus', size: 'l', w: 400, h: 300 }), [184, 184]);
});

test('bookmarks accept web links only and name themselves when no title is given', () => {
  assert.deepEqual(bookmarkFrom('github.com/vercel/next.js', ''), { name: 'Github', url: 'https://github.com/vercel/next.js' });
  assert.deepEqual(bookmarkFrom('https://x.dev', ' Docs '), { name: 'Docs', url: 'https://x.dev' });
  assert.equal(bookmarkFrom('javascript://%0aalert(1)'), null);
  assert.equal(bookmarkFrom('not a link'), null);
});

test('peelFold folds the bottom-left corner onto the pointer and peelEnd clears the sheet', () => {
  assert.equal(peelFold(100, 100, 0, 0), null);
  const f = peelFold(100, 100, 20, -20);
  const [a, b, c, d, e, g] = f.matrix;
  assert.deepEqual([a * 0 + c * 100 + e, b * 0 + d * 100 + g].map((v) => Math.round(v)), [20, 80]);
  assert.equal(f.keep.length, 5);
  assert.equal(f.flap.length, 3);
  for (const dir of [[20, -20], [30, 0], [0, -10], [5, -40]]) {
    const end = peelEnd(120, 90, ...dir);
    assert.equal(peelFold(120, 90, ...end).keep.length, 0);
  }
});

test('flapTime splits a zone time into flap digits', () => {
  const at = new Date('2026-12-17T18:05:00Z');
  assert.deepEqual(flapTime('UTC', at, false), { digits: ['1', '8', '0', '5'], ap: null });
  assert.deepEqual(flapTime('UTC', at, true), { digits: [' ', '6', '0', '5'], ap: 'PM' });
  assert.deepEqual(flapTime('Asia/Kolkata', at, true), { digits: ['1', '1', '3', '5'], ap: 'PM' });
  assert.deepEqual(flapTime('UTC', new Date('2026-12-17T00:07:00Z'), true), { digits: ['1', '2', '0', '7'], ap: 'AM' });
});
