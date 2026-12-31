/* ==========================================================================
   小手机索引 · 交互脚本
   --------------------------------------------------------------------------
   纯原生 JS，无框架、无构建。结构：
     1. 常量 / 工具
     2. 状态
     3. 渲染：导航 / 工具栏 / 列表 / 详情
     4. 路由
     5. 弹窗（公告 / 跳转确认 / 关于）
     6. 公告抽屉
     7. 水波纹
     8. 启动
   ========================================================================== */

(function () {
  'use strict';

  /* ============ 1. 常量 / 工具 ============ */
  var DATA = window.SITE_DATA;
  var STORE_PREFIX = 'xpi_v1_';

  var STEP_DEFS = [
    { key: '内测' },
    { key: '公测' },
    { key: '售前提问' },
    { key: '试玩', opt: true },
    { key: '开售' }
  ];

  var CAT_MAP = {};
  DATA.categories.forEach(function (c) { CAT_MAP[c.id] = c; });

  /* 大类按字母 A→Z 排；同字母保持原顺序 */
  var CATS = DATA.categories.slice().sort(function (a, b) {
    if (a.letter === b.letter) return 0;
    return a.letter < b.letter ? -1 : 1;
  });

  var ICON = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 12.6l4.2 4.2L18.9 7.3" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 10.4V8.2a4 4 0 0 1 8 0v2.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="5.6" y="10.4" width="12.8" height="9.4" rx="2.8" fill="currentColor"/></svg>',
    chevron: '<svg class="nav-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.4" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.8 19.6c.9-3.1 3.8-4.8 7.2-4.8s6.3 1.7 7.2 4.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    empty: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.2" y="4.6" width="17.6" height="14.8" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7.4 10h9.2M7.4 14h5.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  var store = {
    get: function (key) {
      try { return localStorage.getItem(STORE_PREFIX + key); } catch (e) { return null; }
    },
    set: function (key, val) {
      try { localStorage.setItem(STORE_PREFIX + key, val); } catch (e) { /* 隐身模式忽略 */ }
    }
  };

  /* 公告的「已看过」只记在当前这一页的内存里（不写 sessionStorage / localStorage）：
     所以刷新页面、重新进入网站都会重新弹公告，不会因为刷新就被当成"看过了"。 */
  var sess = {
    mem: {},
    get: function (key) {
      return Object.prototype.hasOwnProperty.call(this.mem, key) ? this.mem[key] : null;
    },
    set: function (key, val) {
      this.mem[key] = val;
    }
  };

  function catById(id) { return CAT_MAP[id] || null; }

  function subById(catId, subId) {
    var cat = catById(catId);
    if (!cat || !subId) return null;
    for (var i = 0; i < cat.subs.length; i++) {
      if (cat.subs[i].id === subId) return cat.subs[i];
    }
    return null;
  }

  function itemById(id) {
    for (var i = 0; i < DATA.items.length; i++) {
      if (DATA.items[i].id === id) return DATA.items[i];
    }
    return null;
  }

  /* ---- 收录日期 / 新签 ---- */
  function itemDate(it) {
    return it.addedAt || DATA.defaultAddedAt || '';
  }

  function fmtDate(str) {
    return String(str || '').replace(/-/g, '.');
  }

  /* 与上次访问对比：新增或改过 updatedAt 的条目，本次加载打「新」签；
     对比结果立刻写回，所以刷新一次后小签就消失。 */
  function computeNewIds() {
    var prev = null;
    try { prev = JSON.parse(store.get('seen_items') || 'null'); } catch (e) { prev = null; }

    var cur = {};
    DATA.items.forEach(function (it) {
      cur[it.id] = String(it.updatedAt || itemDate(it));
    });

    var ids = {};
    if (prev) {
      DATA.items.forEach(function (it) {
        if (!(it.id in prev) || prev[it.id] !== cur[it.id]) ids[it.id] = true;
      });
    }
    store.set('seen_items', JSON.stringify(cur));
    return ids;
  }

  /* ---- 里程表式数字 ---- */
  function odometerHTML(value, animate) {
    var str = String(value).replace(/,/g, '');
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var ch = str.charAt(i);
      var posFromRight = str.length - 1 - i;
      var target = Number(ch) + Math.min(posFromRight, 2) * 10; /* 越靠左，多转几圈 */
      var cells = '';
      for (var k = 0; k < 30; k++) cells += '<span>' + (k % 10) + '</span>';
      out += '<span class="odo-d"><span class="odo-strip' + (animate ? '' : ' is-static') +
             '" data-target="' + target + '"' +
             (animate ? '' : ' style="transform:translateY(-' + (target * ODO_CELL) + 'em)"') +
             '>' + cells + '</span></span>';
      if (posFromRight > 0 && posFromRight % 3 === 0) out += '<span class="odo-sep">,</span>';
    }
    return '<span class="odo" aria-label="' + value + '">' + out + '</span>';
  }

  function playOdometer(root) {
    var strips = $$('.odo-strip[data-target]', root || navEl);
    strips.forEach(function (strip) {
      var t = Number(strip.getAttribute('data-target'));
      strip.style.transform = 'translateY(-' + (t * ODO_CELL) + 'em)';
    });
  }

  /* 公告还没确认完（正在显示，或队列里还有），里程表就先别动 */
  function noticeBlocking() {
    if (!modalLayer.hidden && modalLayer.getAttribute('data-closeable') === '0') return true;
    return modalQueue.indexOf('first') >= 0;
  }

  /* 让大数字从 0 滚到目标值（先落定起始位，再改 transform 触发过渡） */
  function startHeroOdo() {
    void toolbarEl.offsetHeight;
    setTimeout(function () { playOdometer(toolbarEl); }, 30);
  }

  function releaseOdo() {
    if (!odoWaiting) return;
    if (!modalLayer.hidden) return;
    if (modalQueue.length) return;
    odoWaiting = false;
    odoPlayed = true;
    startHeroOdo();
  }

  /* ============ 2. 状态 ============ */
  var state = {
    cat: 'all',
    sub: null,
    q: '',
    sort: 'az',
    view: 'home'
  };

  /* 公告频率：false = 每次打开 / 刷新页面各弹一次，同一次浏览里不再重复；
     true = 每次进入网站 / 每次点付费机、免费机都弹（会反复打断，慎用） */
  var NOTICE_EVERY_TIME = false;

  var modalQueue = [];
  var cdTimer = null;
  var currentActions = {};
  var booted = false;
  var NEW_IDS = {};         /* 本次加载需要打「新」签的条目 */
  var odoPlayed = false;    /* 首页大数字本回合是否已经滚过 */
  var odoWaiting = false;   /* 已经渲染好但还没滚：在等公告确认 */
  var ODO_CELL = 1.2;       /* 每一位的高度（em），与 CSS 保持一致 */

  /* DOM */
  var navEl = $('#nav');
  var toolbarEl = $('#toolbar');
  var contentEl = $('#content');
  var detailEl = $('#detail');
  var modalLayer = $('#modalLayer');
  var drawerEl = $('#drawer');
  var scrimEl = $('#scrim');
  var searchInput = $('#searchInput');
  var searchClear = $('#searchClear');
  var noticeDot = $('#noticeDot');
  var noticeListEl = $('#noticeList');

  /* ============ 3. 渲染 ============ */

  /* ---- 3.1 导航 ---- */
  function subIdsOf(it) {
    var ids = [];
    if (it.sub) ids.push(it.sub);
    (it.subs || []).forEach(function (s) {
      if (ids.indexOf(s) === -1) ids.push(s);
    });
    return ids;
  }

  function hasSub(it, subId) {
    return subIdsOf(it).indexOf(subId) !== -1;
  }

  function subNamesOf(it) {
    return subIdsOf(it).map(function (id) {
      var s = subById(it.cat, id);
      return s ? s.name : '';
    }).filter(Boolean);
  }

  function countFor(catId, subId) {
    return DATA.items.filter(function (it) {
      if (catId !== 'all' && it.cat !== catId) return false;
      if (subId) return hasSub(it, subId);
      return true;
    }).length;
  }

  function subChipsHTML(cat) {
    var html = '';
    var activeAll = !state.sub;
    html += '<button class="chip ' + (activeAll ? 'is-active' : '') + '" type="button" data-sub="" data-ripple>全部' +
            '<span class="chip-n">' + countFor(cat.id) + '</span></button>';

    cat.subs.forEach(function (s) {
      var n = countFor(cat.id, s.id);
      html += '<button class="chip ' + (state.sub === s.id ? 'is-active' : '') + '" type="button" data-sub="' + s.id + '" data-ripple>' +
              esc(s.name) + '<span class="chip-n">' + n + '</span></button>';
    });
    return html;
  }

  function renderNav() {
    var html = '';

    html += '<div class="nav-item nav-all ' + (state.cat === 'all' ? 'is-active' : '') + '" data-cat="all" role="button" tabindex="0" data-ripple>' +
            '<span class="nav-letter">ALL</span>' +
            '<span class="nav-name">全部收录</span>' +
            '<span class="nav-count">' + DATA.items.length + '</span>' +
            '</div><div class="nav-sep"></div>';

    CATS.forEach(function (cat) {
      var active = state.cat === cat.id;
      var open = active && cat.subs.length > 0;
      html += '<div class="nav-item ' + (active ? 'is-active' : '') + '" data-cat="' + cat.id + '" role="button" tabindex="0" aria-expanded="' + (open ? 'true' : 'false') + '" data-ripple>' +
              '<span class="nav-letter">' + esc(cat.letter) + '</span>' +
              '<span class="nav-name">' + esc(cat.name) + '</span>' +
              '<span class="nav-count">' + countFor(cat.id) + '</span>' +
              (cat.subs.length ? ICON.chevron : '') +
              '</div>';
      if (open) {
        html += '<div class="sublist">' + subChipsHTML(cat) + '</div>';
      }
    });

    navEl.innerHTML = html;
  }

  /* ---- 3.2 数据筛选 ---- */
  function matchQuery(it, q) {
    if (!q) return true;
    var cat = catById(it.cat);
    var hay = [
      it.name, it.author, it.desc, cat ? cat.name : '',
      subNamesOf(it).join(' '), (it.tags || []).join(' ')
    ].join(' ').toLowerCase();
    return hay.indexOf(q.toLowerCase()) !== -1;
  }

  function visibleItems() {
    var list = DATA.items.filter(function (it) {
      if (it.cat === undefined) return false;
      if (state.cat !== 'all' && it.cat !== state.cat) return false;
      if (state.sub && !hasSub(it, state.sub)) return false;
      return matchQuery(it, state.q);
    });

    var dir = state.sort === 'za' ? -1 : 1;
    list.sort(function (a, b) {
      /* 按名称排：中文走拼音、英文走字母，A→Z / Z→A */
      var r = String(a.name).localeCompare(String(b.name), 'zh-Hans-CN');
      if (r === 0) r = String(a.id).localeCompare(String(b.id));
      return r * dir;
    });
    return list;
  }

  /* ---- 3.3 工具栏 ---- */
  function sortOptionsHTML() {
    var opts = [
      ['az', 'A → Z'],
      ['za', 'Z → A']
    ];
    return opts.map(function (o) {
      return '<option value="' + o[0] + '"' + (state.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('');
  }

  function renderToolbar() {
    var cat = state.cat === 'all' ? null : catById(state.cat);
    var list = visibleItems();
    var eyebrow, title, sub;
    var isOverview = !state.q && state.cat === 'all';

    if (state.q) {
      eyebrow = 'SEARCH';
      title = '搜索结果';
      sub = '关键词「' + state.q + '」· 共 ' + list.length + ' 台';
    } else if (cat) {
      eyebrow = 'CATEGORY · ' + cat.letter;
      title = cat.name;
      sub = cat.desc + ' · 共 ' + list.length + ' 台';
    } else {
      eyebrow = 'ALL ENTRIES';
      title = '全部收录';
      sub = '共 ' + DATA.items.length + ' 台 · 点击卡片可查看详情或前往作者主页';
    }

    var chips = '';
    if (cat && cat.subs.length && !state.q) {
      chips = '<div class="chips-row">' + subChipsHTML(cat) + '</div>';
    }

    var sortBox = '<label class="sortbox"><span>排序</span>' +
        '<select id="sortSelect" aria-label="排序方式">' + sortOptionsHTML() + '</select>' +
      '</label>';

    if (isOverview) {
      /* 「全部收录」：中间一个大的里程表数字 */
      var animateHero = !odoPlayed;
      toolbarEl.innerHTML =
        '<div class="hero">' +
          '<p class="page-eyebrow">' + esc(eyebrow) + '</p>' +
          '<h1 class="page-title">' + esc(title) + '</h1>' +
          '<div class="hero-num" aria-live="polite">' +
            odometerHTML(DATA.items.length, animateHero) +
            '<span class="hero-unit">台</span>' +
          '</div>' +
          '<p class="hero-sub">已收录的小手机 · 点卡片可查看详情或前往作者主页</p>' +
          '<div class="hero-tools">' + sortBox + '</div>' +
        '</div>' + chips;

      if (animateHero) {
        if (noticeBlocking()) {
          /* 公告还没确认：先停在起始位，等点「我已阅读并确认」后再滚上去 */
          odoWaiting = true;
        } else {
          odoPlayed = true;
          odoWaiting = false;
          startHeroOdo();
        }
      }
      bindSort();
      return;
    }

    toolbarEl.innerHTML =
      '<div class="toolbar-head">' +
        '<div>' +
          '<p class="page-eyebrow">' + esc(eyebrow) + '</p>' +
          '<h1 class="page-title">' + esc(title) + '</h1>' +
          '<p class="page-sub">' + esc(sub) + '</p>' +
        '</div>' + sortBox +
      '</div>' + chips;

    bindSort();
  }

  function bindSort() {
    var sel = $('#sortSelect');
    if (!sel) return;
    sel.addEventListener('change', function () {
      state.sort = sel.value;
      renderContent();
    });
  }

  /* ---- 3.4 列表 ---- */
  function cardHTML(it, index) {
    var cat = catById(it.cat) || { name: '未分类' };

    /* 大类标记 + 条目自己的小标签（tags）；副标签 subs 已经取消 */
    var meta = '<span class="pill pill-' + esc(it.cat) + '">' + esc(cat.name) + '</span>';
    (it.tags || []).forEach(function (t) {
      meta += '<span class="tag">' + esc(t) + '</span>';
    });

    var desc = it.desc || ('收录于「' + cat.name + '」，具体玩法与授权请以作者主页或原帖为准。');
    var author = it.author || (it.authorUrl ? '作者主页' : '见原帖');
    var date = fmtDate(itemDate(it));
    var isNew = !!NEW_IDS[it.id];
    var goLabel = it.cat === 'paid' ? '详情 ›' : '打开 ›';

    return '<article class="card' + (isNew ? ' is-new' : '') + '" role="button" tabindex="0" data-id="' + esc(it.id) + '" data-ripple ' +
             'style="animation-delay:' + Math.min(index * 34, 340) + 'ms" ' +
             'aria-label="' + esc(it.name) + (isNew ? '，新收录' : '') + '，收录于 ' + esc(date) + '">' +
             '<div class="card-top">' +
               '<h3 class="card-name">' + esc(it.name) + '</h3>' +
               '<div class="card-side">' +
                 (isNew ? '<span class="new-tag">新</span>' : '') +
                 '<span class="card-date">' + esc(date) + '</span>' +
               '</div>' +
             '</div>' +
             '<div class="card-meta">' + meta + '</div>' +
             '<p class="card-desc">' + esc(desc) + '</p>' +
             '<div class="card-foot">' +
               '<span class="author">' + ICON.user + '<span>' + esc(author) + '</span></span>' +
               '<span class="go">' + goLabel + '</span>' +
             '</div>' +
           '</article>';
  }

  function emptyHTML() {
    var msg = state.q ? '没有找到相关的小手机' : '这个标签下还没有收录';
    var tip = state.q ? '换个关键词试试，或者清空搜索看看全部收录。' : '作者们还在努力，晚点再来看看。';
    return '<div class="empty">' + ICON.empty +
           '<strong>' + esc(msg) + '</strong><p>' + esc(tip) + '</p></div>';
  }

  function renderContent() {
    var list = visibleItems();
    contentEl.innerHTML = list.length
      ? '<div class="grid">' + list.map(cardHTML).join('') + '</div>'
      : emptyHTML();
  }

  /* ---- 3.5 详情 ---- */
  function stepperHTML(it) {
    var progress = it.progress || null;
    var hasData = !!(progress && Object.keys(progress).length);
    var done = 0;

    var steps = STEP_DEFS.map(function (d) {
      var cfg = (progress && progress[d.key]) || {};
      var label = cfg.label || (d.opt ? d.key + '（选做）' : d.key);
      if (cfg.state === 'done') done++;
      return {
        key: d.key,
        state: cfg.state || 'todo',
        url: cfg.url || '',
        label: label,
        note: cfg.note || ''
      };
    });

    var body = steps.map(function (s, i) {
      var next = steps[i + 1];
      var trackCls = 'is-todo';
      if (s.state === 'current') trackCls = 'is-current';
      else if (s.state === 'preparing') trackCls = 'is-preparing';
      else if (s.state === 'done' && next && (next.state === 'done' || next.state === 'current')) trackCls = 'is-done';

      /* 已完成打勾；进行中 / 准备中显示实心点；未开始才显示锁 */
      var icon = s.state === 'done' ? ICON.check : ((s.state === 'preparing' || s.state === 'current') ? '' : ICON.lock);
      var title = s.url
        ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.label) + ' ↗</a>'
        : esc(s.label);

      return '<div class="step ' + s.state + '">' +
               '<span class="step-track ' + trackCls + '" aria-hidden="true"></span>' +
               '<span class="step-dot">' + icon + '</span>' +
               '<span class="step-num">STEP ' + (i + 1) + '</span>' +
               '<span class="step-title">' + title + '</span>' +
               (s.note ? '<span class="step-note">' + esc(s.note) + '</span>' : '') +
             '</div>';
    }).join('');

    var emptyNote = hasData ? '' : '<p class="progress-empty">作者暂未公开这台小手机的开发进度，这里只列出流程步骤；具体进度请以作者主页或原帖为准。</p>';

    return '<div class="stepper-scroll"><div class="stepper">' + body + '</div></div>' +
           '<p class="progress-tip">点击步骤名称可跳转对应链接 · 已完成 ' + done + ' / ' + steps.length + '</p>' +
           emptyNote;
  }

  /* ---- 安装包信息（APK / IPA / TestFlight） ---- */
  var PLAT_DEFS = [
    ['apk', 'APK', '安卓安装包'],
    ['ipa', 'IPA', 'iOS 安装包'],
    ['testflight', 'TestFlight', 'iOS 测试资格']
  ];

  function platState(it, key) {
    var v = it[key];
    if (v === true) return 'on';
    if (v === false) return 'off';
    return 'unknown';
  }

  /* 只列出「确实知道」的项：知道有就写 true，知道没有就写 false，
     没写的（未知）直接不显示，避免每台机都挂一排"未知" */
  function platKnown(it) {
    return PLAT_DEFS.filter(function (d) {
      return it[d[0]] === true || it[d[0]] === false;
    });
  }

  function platChipsHTML(it) {
    var known = platKnown(it);
    if (!known.length) return '';
    return '<div class="plat-chips">' + known.map(function (d) {
      var st = platState(it, d[0]);
      var word = st === 'on' ? '有' : '无';
      return '<span class="plat-chip is-' + st + '" title="' + esc(d[2]) + '">' +
               '<b>' + esc(d[1]) + '</b><i>' + word + '</i>' +
             '</span>';
    }).join('') + '</div>';
  }

  function platformLineHTML(it) {
    var chips = platChipsHTML(it);
    if (!chips && !it.platformNote) return '';
    return '<div class="plat-row">' +
      '<span class="plat-label">安装包</span>' + chips +
      (it.platformNote ? '<span class="plat-note">' + esc(it.platformNote) + '</span>' : '') +
      '</div>';
  }

  function detailHTML(it) {
    var cat = catById(it.cat) || { name: '未分类', letter: '?' };
    /* 详情页：大类 + 小标签 */
    var pills = '<span class="pill pill-' + esc(it.cat) + '">' + esc(cat.name) + '</span>';
    /* 与「安装包」行重复的标签（有 APK / 有 IPA / 有 TestFlight）详情页不再重复显示 */
    (it.tags || []).forEach(function (t) {
      if (/^(有\s*)?(apk|ipa|testflight)$/i.test(String(t).trim())) return;
      pills += '<span class="pill">' + esc(t) + '</span>';
    });

    var authorText = it.author ? esc(it.author) : '见原帖';
    var desc = it.desc || '这台小手机的介绍、授权方式与游玩要求，请以作者主页或原帖为准。';

    var actions = '';
    if (it.authorUrl) actions += '<button class="btn btn-primary" type="button" data-open="author" data-ripple>打开作者主页 ↗</button>';
    if (it.postUrl) actions += '<button class="btn" type="button" data-open="post" data-ripple>查看原帖 ↗</button>';
    if (!it.authorUrl && !it.postUrl) actions += '<button class="btn" type="button" disabled>暂无对外链接</button>';

    var tip = it.cat === 'paid'
      ? '本站仅做信息收录汇总，不做任何购买建议或背书。好不好、有没有瓜，请自行检索核实后再决定。'
      : (it.cat === 'free'
        ? '请先仔细阅读作者的审核要求，确认自己有足够的游玩经验再申请，别给作者带去不必要的麻烦。'
        : '本站仅做信息收录汇总，不提供小手机本体，也不代替作者做任何承诺。');

    return '<button class="back" type="button" id="backBtn" data-ripple>‹ 返回列表</button>' +
      '<article class="detail-card">' +
        '<div class="detail-top">' +
          '<div>' +
            '<div class="detail-pills">' + pills + '</div>' +
            '<h1>' + esc(it.name) + '</h1>' +
            '<p class="detail-author">作者：<b>' + authorText + '</b><span class="dot-sep">·</span>收录于 ' + esc(fmtDate(itemDate(it))) + '</p>' +
          '</div>' +
          '<div class="hero-letter" aria-hidden="true">' + esc(cat.letter) + '</div>' +
        '</div>' +
        '<p class="detail-desc">' + esc(desc) + '</p>' +
        (platformLineHTML(it) ? '<div class="detail-plat">' + platformLineHTML(it) + '</div>' : '') +

        '<section class="detail-block">' +
          '<div class="block-head">' +
            '<h2>开发进度</h2>' +
          '</div>' +
          stepperHTML(it) +
        '</section>' +

        '<div class="detail-actions">' + actions + '</div>' +
        '<p class="detail-note">' + esc(tip) + '</p>' +
      '</article>';
  }

  function renderDetail(id) {
    var it = itemById(id);
    if (!it) {
      location.hash = '#/';
      return;
    }
    state.view = 'detail';
    toolbarEl.hidden = true;
    contentEl.hidden = true;
    detailEl.hidden = false;
    detailEl.innerHTML = detailHTML(it);
    document.title = it.name + ' · 小手机索引';
    window.scrollTo(0, 0);
  }

  /* ============ 4. 路由 ============ */
  function currentRoute() {
    var raw = location.hash.replace(/^#/, '');
    var seg = raw.split('/').filter(Boolean);
    if (seg[0] === 'i' && seg[1]) return { view: 'detail', id: decodeURIComponent(seg[1]) };
    if (seg[0] === 'c' && seg[1]) return { view: 'home', cat: decodeURIComponent(seg[1]) };
    return { view: 'home', cat: 'all' };
  }

  function goHome(cat) {
    searchInput.value = state.q;
    searchClear.hidden = !state.q;
    state.cat = cat || 'all';
    state.sub = null;
    state.view = 'home';
    odoPlayed = false;      /* 每次进入首页，大数字重新从 0 滚一遍 */
    detailEl.hidden = true;
    toolbarEl.hidden = false;
    contentEl.hidden = false;
    document.title = '小手机索引 · 收录站';
    renderNav();
    renderToolbar();
    renderContent();
    afterEnterCategory(state.cat);
    window.scrollTo(0, 0);
  }

  function afterEnterCategory(catId) {
    if (catId === 'paid') queueNotice('paid');
    if (catId === 'free') queueNotice('free');
  }

  function handleRoute() {
    var r = currentRoute();
    if (r.view === 'detail') {
      renderNav();
      renderDetail(r.id);
    } else {
      goHome(r.cat);
    }
  }

  /* ============ 5. 弹窗 ============ */

  function openModal(cfg) {
    if (cdTimer) { clearInterval(cdTimer); cdTimer = null; }
    currentActions = cfg.actions || {};

    var head = '<div class="modal-head">' +
      '<h2>' + esc(cfg.headTitle || '提示') + '</h2>' +
      (cfg.noClose ? '' : '<button class="modal-close" type="button" data-act="close" aria-label="关闭">' + ICON.close + '</button>') +
      '</div>';

    var foot = '';
    if (cfg.foot) {
      foot = '<div class="modal-foot">' +
        '<span class="foot-hint">' + (cfg.footHint || '') + '</span>' +
        '<div class="foot-actions">' + cfg.foot + '</div>' +
        '</div>';
    }

    modalLayer.innerHTML = '<div class="modal ' + (cfg.narrow ? 'is-narrow' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(cfg.headTitle || '提示') + '">' +
      head + '<div class="modal-body">' + cfg.body + '</div>' + foot + '</div>';

    modalLayer.setAttribute('data-dismissible', cfg.dismissible ? '1' : '0');
    modalLayer.setAttribute('data-closeable', cfg.noClose ? '0' : '1');
    modalLayer.hidden = false;
    document.body.classList.add('no-scroll');

    var focusTarget = $('[data-autofocus]', modalLayer) || $('.modal-close', modalLayer) || $('.btn-primary', modalLayer);
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  }

  function closeModal() {
    if (cdTimer) { clearInterval(cdTimer); cdTimer = null; }
    modalLayer.hidden = true;
    modalLayer.innerHTML = '';
    currentActions = {};
    document.body.classList.remove('no-scroll');
    setTimeout(drainQueue, 120);
  }

  modalLayer.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (btn) {
      var act = btn.getAttribute('data-act');
      if (act === 'close') { closeModal(); return; }
      var fn = currentActions[act];
      if (typeof fn === 'function') { fn(btn); return; }
      return;
    }
    if (e.target === modalLayer && modalLayer.getAttribute('data-dismissible') === '1') closeModal();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!modalLayer.hidden) {
        /* 公告弹窗只能点「我已阅读并确认」关闭，Esc 不生效 */
        if (modalLayer.getAttribute('data-closeable') === '0') return;
        closeModal();
        return;
      }
      if (drawerEl.classList.contains('is-open')) closeDrawer();
    }
  });

  /* ---- 5.1 公告内容 ---- */
  function reasonHTML(text) {
    return '<em class="reason">（' + esc(text) + '）</em>';
  }

  function incItem(text, reason) {
    return '<button type="button" class="inc-i" data-reason-btn>' + esc(text) + '</button>' + reasonHTML(reason);
  }

  var NOTICE_BODY = {
    first:
      '<p class="notice-lead">网站开发者X</p>' +
      '<p class="notice-sub">事先声明：本站仅做信息收录汇总，不一定能及时同步各作品的最新开发进度，具体情况以作者主页或原帖为准。</p>' +
      '<p class="notice-goal">网站目的是想鼓励并支持小手机作者们，让更多人看到作者们辛苦做的小手机，所以如果有在使用该网站，可以点赞帖子让更多人看到、开发者也能知道并继续运营下去，如果帖子也被限流，那这个网站就没有意义了，帖子和网站将会被删除</p>' +

      '<div class="notice-lines">' +
        '<p>‼️站内不提供小手机链接，仅提供作者主页和帖子链接‼️</p>' +
        '<p>‼️想要游玩需自行根据作者要求进行审核‼️</p>' +
        '<p>✔️转发本帖</p>' +
        '<p>🚫转发本帖附件</p>' +
        '<p>🚫二传网站链接</p>' +
      '</div>' +

      '<div class="notice-divider"></div>' +

      '<p class="notice-h">站内收录：</p>' +

      '<p class="inc"><b>免费机</b>｛不含：' +
        incItem('仅在社区宣传或仅在社区发布', '原因：因为新手不熟悉社区，让更多人知道社区，会添加作者压力') + '、' +
        incItem('抖音宣传', '原因：抖音宣传会扩圈，圈内默认不提倡，并且也不会像小红书限流，故不收录') + '、' +
        incItem('未成年', '原因：圈内默认卡成年女') + '、' +
        incItem('抄袭者并且至今未取得原谅', '原因：抄袭且至今没有取得原作者原谅') +
      '｝</p>' +

      '<p class="inc"><b>付费机</b>｛不含：' +
        incItem('商业化平台（如：签到领额度聊天、邀请获得额度）', '原因：商业化平台的运营方式与小手机收录范围不符') + '、' +
        incItem('抖音宣传', '原因：抖音宣传会扩圈，圈内默认不提倡，并且也不会像小红书限流，故不收录') + '、' +
        incItem('未成年', '原因：圈内默认卡成年女') + '、' +
        incItem('男作者', '原因：圈内默认卡成年女') + '、' +
        incItem('抄袭者并且至今未取得原谅', '原因：抄袭且至今没有取得原作者原谅') +
      '｝</p>' +

      '<p class="inc-tip">点击「不含…」后面的文字，可以展开括号里的原因详情。</p>' +

      '<div class="notice-chips">' +
        '<span class="notice-chip">已开源</span>' +
        '<span class="notice-chip">已公开</span>' +
        '<span class="notice-chip">开发中</span>' +
      '</div>',

    paid:
      '<p class="notice-sub" style="margin-bottom:14px">付费机 · 购买前请先看这段</p>' +
      '<p class="notice-quote">本站仅做信息收录汇总，不做任何购买建议或背书。小手机到底好不好、有没有瓜、有没有争议，需要大家自行检索、自行核实后再决定是否购买。</p>',

    free:
      '<p class="notice-sub" style="margin-bottom:14px">免费机 · 申请前请先看这段</p>' +
      '<p class="notice-quote">本站只做信息收录汇总，请仔细阅读作者审核要求，确保有足够游玩经验，请勿给 mfj 作者带去不必要的麻烦。</p>'
  };

  var NOTICE_META = {
    first: { head: '公告 · 首次阅读', title: '首次阅读公告', sub: '网站说明、收录范围与转发须知' },
    paid: { head: '公告 · 付费机', title: '付费机提示', sub: '不做购买建议或背书，请自行核实' },
    free: { head: '公告 · 免费机', title: '免费机提示', sub: '请先阅读作者审核要求再申请' }
  };

  function startCountdown(btn, seconds) {
    var left = seconds;
    var label = btn.getAttribute('data-label') || '我已阅读并确认';
    btn.textContent = '请阅读公告（' + left + 's）';
    cdTimer = setInterval(function () {
      left -= 1;
      if (left <= 0) {
        clearInterval(cdTimer);
        cdTimer = null;
        btn.disabled = false;
        btn.textContent = label;
        btn.setAttribute('data-autofocus', '1');
      } else {
        btn.textContent = '请阅读公告（' + left + 's）';
      }
    }, 1000);
  }

  function showNotice(kind, opts) {
    opts = opts || {};
    var wait = opts.wait !== false;
    var meta = NOTICE_META[kind] || NOTICE_META.first;

    sess.set('notice_' + kind, '1');
    renderDrawer();
    updateDot();

    var confirmBtn = '<button class="btn btn-primary" type="button" data-act="confirm" data-ripple ' +
      'data-label="我已阅读并确认"' + (wait ? ' disabled' : '') + '>' +
      (wait ? '请阅读公告（10s）' : '我已阅读并确认') + '</button>';

    openModal({
      headTitle: meta.head,
      body: NOTICE_BODY[kind],
      foot: confirmBtn,
      noClose: true,          /* 公告只能点确认关闭，没有右上角的叉 */
      footHint: '该公告会保存在右上角「公告」里，随时可以再看',
      actions: {
        confirm: function () { closeModal(); }
      }
    });

    var btn = $('[data-act="confirm"]', modalLayer);
    if (btn && wait) startCountdown(btn, 10);
  }

  function queueNotice(kind) {
    if (!NOTICE_EVERY_TIME && sess.get('notice_' + kind)) return;
    modalQueue.push(kind);
    drainQueue();
  }

  function drainQueue() {
    if (!booted) return;
    if (!modalLayer.hidden) return;
    if (!modalQueue.length) { releaseOdo(); return; }
    var kind = modalQueue.shift();
    setTimeout(function () { showNotice(kind, { wait: true }); }, 260);
  }

  /* ---- 5.2 跳转确认 ---- */
  function confirmJump(it) {
    var hasAuthor = !!it.authorUrl;
    var url = hasAuthor ? it.authorUrl : it.postUrl;
    var title = hasAuthor ? '是否跳转作者主页？' : '是否跳转原帖？';

    var body =
      '<p class="notice-sub" style="margin-bottom:4px">' + esc(it.name) + '</p>' +
      '<p class="modal-meta">收录于 ' + esc(fmtDate(itemDate(it))) + '</p>' +
      platformLineHTML(it) +
      '<p class="notice-body-text" style="margin-top:12px">' +
        (hasAuthor
          ? '将打开作者' + (it.author ? '「' + esc(it.author) + '」' : '') + '的小红书主页。'
          : '将打开这台小手机的原帖。') +
        '本站不提供小手机本体，只提供作者主页与帖子链接；想要游玩请按作者的要求自行审核。' +
      '</p>';

    var foot = '<button class="btn" type="button" data-act="close" data-ripple>取消</button>' +
      (it.cat === 'paid'
        ? '<button class="btn" type="button" data-act="detail" data-ripple>查看详情</button>'
        : '') +
      (url ? '<button class="btn btn-primary" type="button" data-act="open" data-ripple>' +
        (hasAuthor ? '打开作者主页 ↗' : '打开原帖 ↗') + '</button>' : '');

    openModal({
      headTitle: title,
      body: body,
      foot: foot,
      narrow: true,
      dismissible: true,
      actions: {
        detail: function () {
          closeModal();
          location.hash = '#/i/' + it.id;
        },
        open: function () {
          window.open(url, '_blank', 'noopener');
          closeModal();
        }
      }
    });
    modalLayer.setAttribute('data-dismissible', '1');
  }

  /* ---- 5.3 关于本站 ---- */
  function showAbout() {
    openModal({
      headTitle: '关于本站',
      narrow: true,
      dismissible: true,
      body:
        '<p class="notice-sub" style="margin-bottom:10px">小手机索引 · Phone Index</p>' +
        '<p class="notice-body-text">这里是一个纯前端的小手机信息索引站：只收录作者主页与帖子链接，不提供任何小手机本体、安装包或跳转下载。</p>' +
        '<p class="notice-body-text" style="margin-top:12px">页面使用原生 HTML / CSS / JS 编写，界面参考 Apple 白色玻璃风格。</p>',
      foot: '<button class="btn btn-primary" type="button" data-act="close" data-ripple>知道了</button>'
    });
    modalLayer.setAttribute('data-dismissible', '1');
  }

  /* ============ 6. 公告抽屉 ============ */
  function updateDot() {
    var unseen = ['first', 'paid', 'free'].some(function (k) { return !sess.get('notice_' + k); });
    noticeDot.hidden = !unseen;
  }

  function renderDrawer() {
    var list = ['first', 'paid', 'free'].map(function (kind) {
      var meta = NOTICE_META[kind];
      var dot = sess.get('notice_' + kind) ? '' : '<span class="n-dot"></span>';
      return '<li><button type="button" data-notice="' + kind + '" data-ripple>' +
        '<span class="n-title">' + dot + esc(meta.title) + '</span>' +
        '<span class="n-sub">' + esc(meta.sub) + '</span>' +
        '</button></li>';
    }).join('');
    noticeListEl.innerHTML = list;
    updateDot();
  }

  function openDrawer() {
    renderDrawer();
    drawerEl.classList.add('is-open');
    drawerEl.setAttribute('aria-hidden', 'false');
    scrimEl.classList.add('is-open');
    document.body.classList.add('no-scroll');
  }

  function closeDrawer() {
    drawerEl.classList.remove('is-open');
    drawerEl.setAttribute('aria-hidden', 'true');
    scrimEl.classList.remove('is-open');
    if (modalLayer.hidden) document.body.classList.remove('no-scroll');
  }

  /* ============ 7. 水波纹 ============ */
  document.addEventListener('pointerdown', function (e) {
    var host = e.target.closest && e.target.closest('[data-ripple]');
    if (!host || host.hasAttribute('disabled')) return;

    var rect = host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    var x = e.clientX - rect.left;
    var y = e.clientY - rect.top;
    if (e.clientX === 0 && e.clientY === 0) { x = rect.width / 2; y = rect.height / 2; }

    var d = 2 * Math.max(
      Math.hypot(x, y),
      Math.hypot(rect.width - x, y),
      Math.hypot(x, rect.height - y),
      Math.hypot(rect.width - x, rect.height - y)
    );

    var ink = document.createElement('span');
    ink.className = 'ripple-ink' +
      (host.classList.contains('btn-primary') || host.classList.contains('btn-dark') ? ' is-light' : '');

    ink.style.width = ink.style.height = d + 'px';
    ink.style.left = x + 'px';
    ink.style.top = y + 'px';
    host.appendChild(ink);

    setTimeout(function () {
      if (ink.parentNode) ink.parentNode.removeChild(ink);
    }, 640);
  });

  /* ============ 8. 交互绑定 ============ */

  /* 导航点击 */
  navEl.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip');
    if (chip) {
      var sub = chip.getAttribute('data-sub') || '';
      state.sub = (state.sub === sub || !sub) ? null : sub;
      renderNav();
      renderToolbar();
      renderContent();
      return;
    }

    var item = e.target.closest('.nav-item');
    if (!item) return;
    var cat = item.getAttribute('data-cat');
    if (cat === 'all') {
      state.sub = null;
      if (location.hash === '#/' || location.hash === '') goHome('all');
      else location.hash = '#/';
    } else {
      state.sub = null;
      var target = '#/c/' + cat;
      if (location.hash === target) goHome(cat);
      else location.hash = target;
    }
  });

  navEl.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var item = e.target.closest('.nav-item');
    if (!item) return;
    e.preventDefault();
    item.click();
  });

  /* 工具栏里的小类筛选 */
  toolbarEl.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip');
    if (!chip) return;
    var sub = chip.getAttribute('data-sub') || '';
    state.sub = (state.sub === sub || !sub) ? null : sub;
    renderNav();
    renderToolbar();
    renderContent();
  });

  /* 卡片点击 */
  contentEl.addEventListener('click', function (e) {
    var card = e.target.closest('.card');
    if (!card) return;
    var it = itemById(card.getAttribute('data-id'));
    if (it) confirmJump(it);
  });

  contentEl.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var card = e.target.closest('.card');
    if (!card) return;
    e.preventDefault();
    card.click();
  });

  /* 详情页操作 */
  detailEl.addEventListener('click', function (e) {
    if (e.target.closest('#backBtn')) {
      var back = state.cat === 'all' ? '#/' : '#/c/' + state.cat;
      location.hash = back;
      return;
    }

    var openBtn = e.target.closest('[data-open]');
    if (openBtn) {
      var id = currentRoute().id;
      var it = itemById(id);
      if (!it) return;
      var url = openBtn.getAttribute('data-open') === 'author' ? it.authorUrl : it.postUrl;
      if (url) window.open(url, '_blank', 'noopener');
    }
  });

  /* 搜索 */
  var searchTimer = null;
  searchInput.addEventListener('input', function () {
    var val = searchInput.value.trim();
    searchClear.hidden = !val;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      state.q = val;
      if (state.view === 'detail') {
        location.hash = '#/';
        return;
      }
      renderToolbar();
      renderContent();
    }, 110);
  });

  searchClear.addEventListener('click', function () {
    searchInput.value = '';
    state.q = '';
    searchClear.hidden = true;
    renderToolbar();
    renderContent();
    searchInput.focus();
  });

  document.addEventListener('keydown', function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (e.key === '/' && !typing) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  });

  /* 公告抽屉 */
  $('#noticesBtn').addEventListener('click', openDrawer);
  $('#drawerClose').addEventListener('click', closeDrawer);
  scrimEl.addEventListener('click', closeDrawer);

  noticeListEl.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-notice]');
    if (!btn) return;
    closeDrawer();
    showNotice(btn.getAttribute('data-notice'), { wait: false });
  });

  $('#aboutBtn').addEventListener('click', showAbout);

  /* 公告里的原因展开 */
  modalLayer.addEventListener('click', function (e) {
    var reasonBtn = e.target.closest('[data-reason-btn]');
    if (reasonBtn) reasonBtn.classList.toggle('is-open');
  });

  /* ============ 9. 启动 ============ */
  function init() {
    var yearEl = $('#year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    renderDrawer();

    /* 先算「新」签，再渲染列表 */
    NEW_IDS = computeNewIds();

    /* 首次进入的公告排在最前面，其余公告依次排队，一次只显示一个 */
    if (NOTICE_EVERY_TIME || !sess.get('notice_first')) modalQueue.push('first');

    window.addEventListener('hashchange', handleRoute);
    handleRoute();

    booted = true;
    setTimeout(drainQueue, 700);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
