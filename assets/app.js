/* تطبيق الموقع: حساب، إدخال بيانات، خطة، متابعة. من غير مكتبات. */
(function () {
    'use strict';

    var LS = 'fitness.v1';
    var state = {
        db: { users: {}, session: null },
        user: null,
        demo: false,
        route: 'home',
        authMode: 'signup',
        planTab: 'train',
        toast: ''
    };

    /* ================= helpers ================= */
    function $(sel) { return document.querySelector(sel); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function isoDate(d) {
        var x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
        return x.toISOString().slice(0, 10);
    }
    function fmtDate(s) {
        try {
            return new Date(s + 'T12:00:00').toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' });
        } catch (e) { return s; }
    }
    function todayIdx() { return (new Date().getDay() + 1) % 7; }

    /* ================= storage ================= */
    function loadDb() {
        try {
            var raw = localStorage.getItem(LS);
            if (!raw) return { users: {}, session: null };
            var db = JSON.parse(raw);
            db.users = db.users || {};
            return db;
        } catch (e) { return { users: {}, session: null }; }
    }
    function saveDb() {
        if (state.demo) return;
        try { localStorage.setItem(LS, JSON.stringify(state.db)); } catch (e) { /* المخزن ممتلئ أو مقفول */ }
    }
    function saveUser() {
        if (!state.user || state.demo) return;
        state.db.users[state.user.username] = state.user;
        saveDb();
    }

    /* ================= كلمة السر ================= */
    function bufToB64(buf) {
        var bytes = new Uint8Array(buf), s = '';
        for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
        return btoa(s);
    }
    function b64ToBuf(b64) {
        var s = atob(b64), bytes = new Uint8Array(s.length);
        for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
        return bytes;
    }
    function fallbackHash(s) {
        var h = 5381;
        for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
        return 'fb' + Math.abs(h).toString(36) + s.length;
    }
    function hashPassword(password, saltB64) {
        if (!(window.crypto && window.crypto.subtle)) {
            return Promise.resolve({ salt: 'nocc', hash: fallbackHash(password), weak: true });
        }
        var salt = saltB64 ? b64ToBuf(saltB64) : window.crypto.getRandomValues(new Uint8Array(16));
        var enc = new TextEncoder();
        return window.crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
            .then(function (key) {
                return window.crypto.subtle.deriveBits(
                    { name: 'PBKDF2', salt: salt, iterations: 120000, hash: 'SHA-256' }, key, 256
                );
            })
            .then(function (bits) {
                return { salt: bufToB64(salt), hash: bufToB64(bits) };
            });
    }

    /* ================= حساب ================= */
    function currentUser() {
        if (state.demo) return state.user;
        if (!state.db.session) return null;
        return state.db.users[state.db.session] || null;
    }

    function signup(name, username, password) {
        var u = String(username || '').trim().toLowerCase();
        if (u.length < 3) return Promise.reject('اسم المستخدم لازم 3 حروف على الأقل.');
        if (state.db.users[u]) return Promise.reject('اسم المستخدم ده مستخدم. جرب اسم تاني.');
        if (String(password || '').length < 8) return Promise.reject('كلمة السر لازم 8 حروف أو أرقام على الأقل.');
        return hashPassword(password).then(function (h) {
            var user = {
                username: u,
                name: String(name || '').trim() || u,
                salt: h.salt,
                hash: h.hash,
                createdAt: isoDate(new Date()),
                profile: null,
                measurements: [],
                sessions: [],
                habits: {},
                progress: {},
                stats: { sessions: 0, measures: 0, streakBest: 0 }
            };
            state.db.users[u] = user;
            state.db.session = u;
            saveDb();
            state.user = user;
            return user;
        });
    }

    function login(username, password) {
        var u = String(username || '').trim().toLowerCase();
        var user = state.db.users[u];
        if (!user) return Promise.reject('مفيش حساب بالاسم ده على الجهاز.');
        return hashPassword(password, user.salt === 'nocc' ? null : user.salt).then(function (h) {
            if (h.hash !== user.hash) throw 'كلمة السر غلط.';
            state.db.session = u;
            saveDb();
            state.user = user;
            return user;
        });
    }

    var ICONS = {
        home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.6 12 3l9 7.6"/><path d="M5.5 9.6V21h13V9.6"/></svg>',
        plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4.5h6"/><path d="M9 11h6M9 15h4"/></svg>',
        chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V5"/><path d="M4 20h16"/><path d="M8 17l4-5 3 3 5-7"/></svg>',
        user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 21c0-3.6 3.4-5.8 7.5-5.8s7.5 2.2 7.5 5.8"/></svg>',
        pulse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2-5 3 10 2.5-6 1.5 3h5"/></svg>',
        dumbbell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10"/></svg>',
        barbell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16"/><rect x="1.5" y="8.5" width="3" height="7" rx="1"/><rect x="19.5" y="8.5" width="3" height="7" rx="1"/></svg>',
        shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 2.8v5.7c0 4.4-2.9 7.4-7 9-4.1-1.6-7-4.6-7-9V5.8L12 3z"/><path d="M9 12l2 2 4-4"/></svg>'
    };
    var TRACK_ICON = { endurance: 'pulse', strength: 'dumbbell', muscle: 'barbell', martial: 'shield' };
    function trackIcon(k) { return '<span class="tico">' + (ICONS[TRACK_ICON[k]] || ICONS.dumbbell) + '</span>'; }

    /* ================= التنقل ================= */
    function go(route) { location.hash = '#/' + route; }

    function readRoute() {
        var h = location.hash.replace(/^#\/?/, '');
        var parts = h.split('?');
        state.route = parts[0] || 'home';
        var m = /tab=(train|food|dev)/.exec(parts[1] || '');
        if (m) state.planTab = m[1];
        return state.route;
    }

    var NAV = [
        { route: 'app', label: 'النهاردة', ico: 'home' },
        { route: 'plan', label: 'خطتي', ico: 'plan' },
        { route: 'progress', label: 'التقدم', ico: 'chart' },
        { route: 'account', label: 'حسابي', ico: 'user' }
    ];

    function renderNav() {
        var nav = $('#topnav'), bottom = $('#bottomnav');
        var user = currentUser();
        if (!user) {
            nav.innerHTML = '<a href="#/auth">دخول</a>';
            bottom.innerHTML = '';
            return;
        }
        nav.innerHTML = NAV.map(function (n) {
            return '<a href="#/' + n.route + '" class="' + (state.route === n.route ? 'on' : '') + '">' + n.label + '</a>';
        }).join('');
        bottom.innerHTML = '<div class="inner">' + NAV.map(function (n) {
            return '<a href="#/' + n.route + '" class="' + (state.route === n.route ? 'on' : '') + '"><span class="ico">' + ICONS[n.ico] + '</span>' + n.label + '</a>';
        }).join('') + '</div>';
    }

    /* ================= شاشات ================= */
    function render() {
        readRoute();
        var user = currentUser();
        state.user = user;
        var view = $('#view');
        var html = '';

        if (state.toast) {
            html += '<div class="callout note" id="toast"><b>تم</b>' + esc(state.toast) + '</div>';
            state.toast = '';
        }

        if (!user) {
            if (state.route === 'auth') html += viewAuth();
            else if (state.route === 'demo') { startDemo(); return; }
            else html += viewLanding();
        } else if (!user.profile) {
            html += viewOnboarding(user);
        } else {
            if (state.route === 'plan') html += viewPlan(user);
            else if (state.route === 'progress') html += viewProgress(user);
            else if (state.route === 'account') html += viewAccount(user);
            else if (state.route === 'onboarding') html += viewOnboarding(user);
            else html += viewDashboard(user);
        }

        view.innerHTML = html;
        renderNav();
        bind(user);
        window.scrollTo(0, 0);
    }

    /* ---------- الصفحة الرئيسية ---------- */
    function viewLanding() {
        var tracks = Object.keys(DATA.tracks).map(function (k) {
            var t = DATA.tracks[k];
            return '<div class="card tight"><h3>' + trackIcon(k) + ' ' + esc(t.name) + '</h3><div class="small" style="color:var(--muted)">' + esc(t.goal) + '</div></div>';
        }).join('');
        var diets = Object.keys(DATA.diets).map(function (k) {
            return '<span class="chip">' + esc(DATA.diets[k].name) + '</span>';
        }).join('');

        return '' +
            '<section class="hero">' +
            '<span class="badge">نسخة أولى</span>' +
            '<h1>خطة تمرين وأكل على مقاس جسمك</h1>' +
            '<p class="lead">تدخل بياناتك مرة واحدة، وتطلعلك خطة: تمرين في البيت، وأكل من مطبخك، ومتابعة بالشريط مش بالميزان.</p>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">' +
            '<a class="btn" href="#/auth">اعمل حساب</a>' +
            '<a class="btn ghost" href="#/demo">جرب من غير حساب</a>' +
            '</div>' +
            '</section>' +
            '<section class="card">' +
            '<h2>إزاي بيشتغل</h2>' +
            '<div class="steps">' +
            '<div class="step"><div class="num">1</div><div><b>تسجل بياناتك</b><div class="small" style="color:var(--muted)">السن، الطول، الوزن، هدفك، وأيام التمرين المتاحة.</div></div></div>' +
            '<div class="step"><div class="num">2</div><div><b>تختار اللي يهمك</b><div class="small" style="color:var(--muted)">تحمل، قوة، عضل، فنون قتالية ودفاع عن النفس، أو كلهم.</div></div></div>' +
            '<div class="step"><div class="num">3</div><div><b>تاخد خطتك</b><div class="small" style="color:var(--muted)">سعرات، بروتين، جدول أسبوعي، وتمارين بمستويات بتزيد معاك.</div></div></div>' +
            '<div class="step"><div class="num">4</div><div><b>تتابع وتتقدم</b><div class="small" style="color:var(--muted)">تسجل تمرينك وقياساتك، والخطة بتتظبط على حسب اللي بيحصل.</div></div></div>' +
            '</div></section>' +
            '<h2 style="margin:18px 0 10px">مسارات التمرين</h2>' +
            '<div class="grid two">' + tracks + '</div>' +
            '<div class="card"><h3>أنظمة أكل مختلفة</h3><div class="chips">' + diets + '</div>' +
            '<p class="small" style="color:var(--muted);margin-top:10px">تختار النظام اللي يناسبك، والسعرات بتتظبط على وزنك وهدفك.</p></div>' +
            '<div class="callout warn"><b>قبل ما تبدأ</b>' + esc(DATA.disclaimer) + '</div>' +
            '<div class="footer">خطط · نسخة أولى · ديسمبر 2026</div>';
    }

    /* ---------- دخول / حساب جديد ---------- */
    function viewAuth() {
        var isSignup = state.authMode !== 'login';
        return '<div style="padding-top:20px"></div>' +
            '<div class="card">' +
            '<div class="tabs">' +
            '<button data-auth="signup" class="' + (isSignup ? 'on' : '') + '">حساب جديد</button>' +
            '<button data-auth="login" class="' + (!isSignup ? 'on' : '') + '">دخول</button>' +
            '</div>' +
            '<form id="authForm">' +
            (isSignup ? '<div class="field"><label for="f-name">اسمك</label><input id="f-name" autocomplete="name" required></div>' : '') +
            '<div class="field"><label for="f-user">اسم المستخدم</label><input id="f-user" autocomplete="username" required></div>' +
            '<div class="field"><label for="f-pass">كلمة السر</label><input id="f-pass" type="password" autocomplete="' + (isSignup ? 'new-password' : 'current-password') + '" required>' +
            '<div class="hint">8 حروف أو أرقام على الأقل.</div></div>' +
            '<button class="btn block" type="submit">' + (isSignup ? 'اعمل الحساب' : 'دخول') + '</button>' +
            '<div id="authErr" class="callout danger hidden" style="margin-top:12px"></div>' +
            '</form>' +
            '</div>' +
            '<div class="callout note"><b>النسخة الأولى</b>الحساب والبيانات محفوظين على الجهاز ده بس. يعني لو فتحت الموقع من موبايل تاني، الحساب مش هيكون موجود. الحساب اللي يشتغل على أي جهاز محتاج خدمة تخزين على النت، وده قرار لسه محتاجينه منك.</div>';
    }

    /* ---------- إدخال البيانات ---------- */
    function viewOnboarding(user) {
        var p = (user && user.profile) || {};
        var cond = p.conditions || [];
        var tracks = p.tracks || ['strength', 'endurance'];

        function opts(obj, sel) {
            return Object.keys(obj).map(function (k) {
                return '<option value="' + k + '"' + (sel === k ? ' selected' : '') + '>' + esc(obj[k].label) + '</option>';
            }).join('');
        }

        return '<div style="padding-top:18px"></div>' +
            '<h1>' + (p.name ? 'تعديل بياناتك' : 'بياناتك') + '</h1>' +
            '<p class="small" style="color:var(--muted)">البيانات دي بتتحسب منها السعرات والبروتين والجدول. تقدر تغيرها في أي وقت.</p>' +
            '<form id="profileForm">' +
            '<div class="card">' +
            '<h3>الأساسيات</h3>' +
            '<div class="field"><label for="p-name">الاسم</label><input id="p-name" value="' + esc(p.name || (user && user.name) || '') + '" required></div>' +
            '<div class="row2">' +
            '<div class="field"><label for="p-sex">النوع</label><select id="p-sex">' +
            '<option value="male"' + (p.sex === 'male' ? ' selected' : '') + '>ذكر</option>' +
            '<option value="female"' + (p.sex === 'female' ? ' selected' : '') + '>أنثى</option>' +
            '</select></div>' +
            '<div class="field"><label for="p-age">السن</label><input id="p-age" type="number" min="14" max="90" value="' + (p.age || '') + '" required></div>' +
            '</div>' +
            '<div class="row2">' +
            '<div class="field"><label for="p-height">الطول (سم)</label><input id="p-height" type="number" min="120" max="220" value="' + (p.height || '') + '" required></div>' +
            '<div class="field"><label for="p-weight">الوزن (كجم)</label><input id="p-weight" type="number" min="30" max="300" step="0.5" value="' + (p.weight || '') + '" required></div>' +
            '</div>' +
            '</div>' +

            '<div class="card">' +
            '<h3>هدفك</h3>' +
            '<div class="field"><label for="p-goal">الهدف الأساسي</label><select id="p-goal">' + opts(Engine.GOALS, p.goal || 'lose') + '</select></div>' +
            '<div class="field"><label for="p-activity">حركتك في اليوم</label><select id="p-activity">' + opts(Engine.ACTIVITY, p.activity || 'light') + '</select></div>' +
            '<div class="row2">' +
            '<div class="field"><label for="p-days">أيام التمرين في الأسبوع</label><select id="p-days">' +
            [2, 3, 4, 5, 6].map(function (n) { return '<option value="' + n + '"' + ((p.daysPerWeek || 3) === n ? ' selected' : '') + '>' + n + ' أيام</option>'; }).join('') +
            '</select></div>' +
            '<div class="field"><label for="p-diet">نظام الأكل</label><select id="p-diet">' +
            Object.keys(DATA.diets).map(function (k) {
                return '<option value="' + k + '"' + ((p.diet || 'balanced') === k ? ' selected' : '') + '>' + esc(DATA.diets[k].name) + '</option>';
            }).join('') + '</select></div>' +
            '</div>' +
            '</div>' +

            '<div class="card">' +
            '<h3>إيه اللي عايزه في التمرين</h3>' +
            '<p class="small" style="color:var(--muted)">اختار مسار أو أكتر. الجدول هيتوزع عليهم.</p>' +
            '<div class="chips" id="trackChips">' +
            Object.keys(DATA.tracks).map(function (k) {
                var on = tracks.indexOf(k) !== -1;
                return '<button type="button" class="chip ' + (on ? 'on' : '') + '" data-track="' + k + '">' + DATA.tracks[k].icon + ' ' + esc(DATA.tracks[k].name) + '</button>';
            }).join('') +
            '</div>' +
            '</div>' +

            '<div class="card">' +
            '<h3>حالتك الصحية</h3>' +
            '<p class="small" style="color:var(--muted)">اختار اللي ينطبق عليك. ده بيغير الخطة للأمان، مش تشخيص.</p>' +
            DATA.conditions.map(function (c) {
                return '<label class="check"><input type="checkbox" data-cond="' + c.id + '"' + (cond.indexOf(c.id) !== -1 ? ' checked' : '') + '><span>' + esc(c.name) + '</span></label>';
            }).join('') +
            '</div>' +

            '<button class="btn block" type="submit">احفظ واعرض خطتي</button>' +
            '<div class="callout note" style="margin-top:12px">' + esc(DATA.disclaimer) + '</div>' +
            '</form>';
    }

    /* ---------- شاشة المنع: مفيش خطة خالص ---------- */
    function blockedScreen(plan) {
        var s = plan.safety;
        return '<div style="padding-top:18px"></div>' +
            '<h1>مش هنطلعلك خطة</h1>' +
            '<div class="callout danger"><b>السبب</b>' + s.reasons.map(esc).join('<br>') + '</div>' +
            '<div class="card"><h3>ليه الموقع وقف هنا</h3>' +
            '<p>في الحالة دي أي سعرات أو تمرين نطلعها لك يبقى تخمين، وممكن يأذي. عشان كده مفيش خطة أكل ولا جدول تمرين، والقرار للدكتور.</p>' +
            '<div class="item"><span class="ico">•</span><div class="d">مفيش سعرات، ولا بروتين، ولا مية، ولا جدول تمرين، ولا قالب أكل في الحالة دي.</div></div>' +
            '<div class="item"><span class="ico">•</span><div class="d">الخطوة الجاية: كشف عند دكتور باطنة أو أخصائي تغذية، وخد معاك سنك وطولك ووزنك وأي تحاليل عندك.</div></div>' +
            '</div>' +
            '<div class="callout warn"><b>علامات وقف</b>' + DATA.stopSigns.map(esc).join(' · ') + '</div>' +
            '<div class="callout note">' + esc(DATA.disclaimer) + '</div>' +
            '<div class="chips"><a class="btn small subtle" href="#/account">بياناتي</a><a class="btn small ghost" href="#/progress">قياساتي</a></div>';
    }

    /* ---------- الرئيسية بعد الدخول ---------- */
    function viewDashboard(user) {
        var p = user.profile;
        var plan = Engine.buildPlan(p);
        var tg = plan.targets;
        var s = plan.safety;
        var lvl = Engine.xpFor(user);

        if (s.blocked) return blockedScreen(plan);

        var warnHtml = s.warnings.length
            ? '<div class="callout warn"><b>لازم تعرف</b>' + s.warnings.map(esc).join('<br>') + '</div>'
            : '';

        var todayCard = '';
        if (!s.allow.training || !plan.week) {
            todayCard = '<div class="card"><h3>التمرين موقوف دلوقتي</h3>' +
                '<p class="small" style="color:var(--muted)">مفيش جدول تمرين في خطتك لحد ما الدكتور يوافق على التمرين. الأكل محسوب، والتمرين لأ.</p>' +
                '<p class="mb0">لو الدكتور وافق، شيل الحالة الصحية من بياناتك والجدول هيرجع.</p></div>';
        } else {
            var idx = todayIdx();
            var today = plan.week[idx];
            if (today && today.type === 'session') {
                var sess = Engine.sessionFor(p, today.track);
                if (sess) {
                    todayCard = '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
                        '<h3 style="margin:0">' + trackIcon(today.track) + ' ' + esc(sess.title) + '</h3>' +
                        '<span class="pill session">مستوى ' + sess.level + '</span></div>' +
                        '<p class="small" style="color:var(--muted);margin:6px 0 4px">' + esc(sess.note) + '</p>' +
                        sess.exercises.map(function (ex) {
                            return '<div class="ex"><span class="name">' + esc(ex.name) + '</span><span class="reps">' + esc(ex.text) + '</span></div>';
                        }).join('') +
                        '<div class="feedback">' +
                        '<button class="btn small subtle" data-fb="easy" data-track="' + today.track + '">كان سهل</button>' +
                        '<button class="btn small subtle" data-fb="ok" data-track="' + today.track + '">كان مناسب</button>' +
                        '<button class="btn small subtle" data-fb="hard" data-track="' + today.track + '">كان صعب</button>' +
                        '</div>' +
                        '<div class="small" style="color:var(--muted);margin-top:8px">سجل تمرينك بعد ما تخلص، عشان الخطة تزيد معاك.</div>' +
                        '</div>';
                }
            } else if (today && today.type === 'walk') {
                todayCard = '<div class="card"><h3>' + esc(today.label) + '</h3><p class="mb0">' + esc(today.detail || '') + '</p></div>';
            } else {
                todayCard = '<div class="card"><h3>راحة</h3><p class="mb0">الراحة جزء من الخطة. مشي خفيف لو حابب، ومن غير تمرين.</p></div>';
            }
        }

        var habitsToday = user.habits[isoDate(new Date())] || {};
        var habitRows = plan.habits.map(function (h) {
            var on = !!habitsToday[h.id];
            return '<label class="check"><input type="checkbox" data-habit="' + h.id + '"' + (on ? ' checked' : '') + '><span><b>' + esc(h.name) + '</b> <span class="small" style="color:var(--muted)">' + esc(h.detail) + '</span></span></label>';
        }).join('');

        var due = measurementDue(user);
        var dueCard = due.due
            ? '<div class="card" style="border-color:var(--brand);background:var(--brand-soft)"><h3>معاد القياس</h3><p class="small mb0">' + esc(due.text) + '</p><a class="btn small mt" href="#/progress">سجل القياس</a></div>'
            : '';

        var statItems = [];
        if (tg.kcal) statItems.push({ k: 'سعرات اليوم', v: String(tg.kcal) });
        if (tg.protein) statItems.push({ k: 'بروتين', v: tg.protein + '<small> جم</small>' });
        if (tg.water) statItems.push({ k: 'مية', v: tg.water + '<small> لتر</small>' });
        var statsHtml = statItems.length
            ? '<div class="grid three">' + statItems.map(function (x) {
                return '<div class="stat"><div class="k">' + x.k + '</div><div class="v">' + x.v + '</div></div>';
            }).join('') + '</div>'
            : '';

        return warnHtml +
            '<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;padding:16px 0 4px">' +
            '<div><div class="small" style="color:var(--muted)">أهلًا</div><h1 style="margin:0">' + esc(p.name) + '</h1></div>' +
            '<div class="pill">' + esc(lvl.name) + ' · ' + lvl.xp + ' نقطة</div>' +
            '</div>' +
            '<div class="small" style="color:var(--muted);margin-bottom:12px">' + esc(Engine.DAYS[todayIdx()]) + ' · ' + esc(fmtDate(isoDate(new Date()))) + '</div>' +
            dueCard +
            todayCard +
            statsHtml +
            '<div class="card mt"><h3>عادات النهاردة</h3>' + habitRows + '</div>' +
            '<div class="card"><h3>خطتك باختصار</h3>' +
            '<div class="small" style="color:var(--muted)">نظام الأكل: <b>' + (plan.diet ? esc(plan.diet.diet.name) : 'مش محسوب في حالتك') + '</b> · الجدول: ' + (plan.week ? p.daysPerWeek + ' أيام تمرين' : 'التمرين موقوف') + '</div>' +
            '<div class="chips mt">' +
            '<a class="btn small subtle" href="#/plan">خطتي كاملة</a>' +
            '<a class="btn small subtle" href="#/progress">قياساتي وتقدمي</a>' +
            '</div></div>';
    }

    /* ---------- الخطة ---------- */
    function viewPlan(user) {
        var p = user.profile;
        var plan = Engine.buildPlan(p);
        if (plan.safety.blocked) return blockedScreen(plan);
        var tab = state.planTab || 'train';
        var body = tab === 'train' ? tabTrain(user, plan) : tab === 'food' ? tabFood(user, plan) : tabDev(user, plan);

        return '<div style="padding-top:16px"></div>' +
            '<h1>خطتي</h1>' +
            '<div class="tabs">' +
            '<button data-tab="train" class="' + (tab === 'train' ? 'on' : '') + '">التمرين</button>' +
            '<button data-tab="food" class="' + (tab === 'food' ? 'on' : '') + '">الأكل</button>' +
            '<button data-tab="dev" class="' + (tab === 'dev' ? 'on' : '') + '">التطور</button>' +
            '</div>' + body;
    }

    function tabTrain(user, plan) {
        var p = user.profile;
        var s = plan.safety;
        if (!s.allow.training || !plan.week) {
            return '<div class="card"><h3>التمرين موقوف</h3>' +
                '<p>خطتك فيها أكل محسوب، لكن مفيش جدول تمرين، لأن الحالة اللي اخترتها بتحتاج موافقة دكتور قبل أي مجهود.</p>' +
                '<p class="mb0" style="color:var(--muted)">' + s.warnings.map(esc).join('<br>') + '</p></div>';
        }
        var idx = todayIdx();
        var weekRows = plan.week.map(function (d) {
            var pill = d.type === 'session' ? 'session' : d.type === 'walk' ? 'walk' : 'rest';
            var label = d.type === 'session' ? DATA.tracks[d.track].name : d.label;
            return '<div class="dayrow ' + (d.index === idx ? 'today' : '') + '">' +
                '<div class="dname">' + esc(d.day) + '</div>' +
                '<div class="dlabel">' + (d.type === 'session' ? trackIcon(d.track) : '') + esc(label) + '</div>' +
                '<span class="pill ' + pill + '">' + (d.type === 'session' ? 'تمرين' : d.type === 'walk' ? 'مشي' : 'راحة') + '</span>' +
                '</div>';
        }).join('');

        var levels = plan.tracks.map(function (k) {
            var sess = Engine.sessionFor(p, k);
            if (!sess) return '';
            var st = Engine.trackState(p, k);
            return '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
                '<h3 style="margin:0">' + trackIcon(k) + ' ' + esc(DATA.tracks[k].name) + '</h3>' +
                '<span class="pill session">مستوى ' + sess.level + '</span></div>' +
                '<div class="small" style="color:var(--muted);margin:4px 0 8px">' + esc(sess.title) + ' · ' + st.sessions + ' تمرين مسجل</div>' +
                sess.exercises.map(function (ex) {
                    return '<div class="ex"><span class="name">' + esc(ex.name) + '</span><span class="reps">' + esc(ex.text) + '</span></div>';
                }).join('') +
                '</div>';
        }).join('');

        return '<div class="card"><h3>جدول الأسبوع</h3><div class="week">' + weekRows + '</div>' +
            '<div class="small" style="color:var(--muted);margin-top:10px">تقدر تغير عدد الأيام من بياناتك في حسابك.</div></div>' +
            levels +
            '<div class="callout warn"><b>قبل أي تمرين</b>تسخين 5 دقايق، ولو حسيت بألم في الصدر أو ضيق نفس أو دوخة، وقف فورًا. علامات الوقف: ' + DATA.stopSigns.map(esc).join(' · ') + '</div>';
    }

    function tabFood(user, plan) {
        if (!plan.diet) {
            return '<div class="card"><h3>الأكل مش محسوب</h3>' +
                '<p>في حالتك السعرات والبروتين والمية لازم يحددهم الدكتور، فمش بنحسبهم هنا ومش بنطلع قالب أكل.</p>' +
                '<p class="mb0" style="color:var(--muted)">' + plan.safety.warnings.map(esc).join('<br>') + '</p></div>';
        }
        var tg = plan.targets;
        var d = plan.diet.diet;
        var dayTemplate = d.slots.map(function (slot) {
            return '<div class="meal"><h4>' + esc(slot.name) + ' <span class="pill">' + plan.diet.multText + ' الكمية</span></h4><ul>' +
                slot.options.map(function (o) { return '<li>' + esc(o) + '</li>'; }).join('') + '</ul></div>';
        }).join('');

        var weekRows = d.week.map(function (w) {
            return '<div class="item"><div><div class="n">' + esc(w.day) + '</div><div class="d">' + esc(w.lunch) + '</div></div></div>';
        }).join('');

        return '<div class="grid three">' +
            '<div class="stat"><div class="k">سعرات</div><div class="v">' + tg.kcal + '</div></div>' +
            '<div class="stat"><div class="k">بروتين</div><div class="v">' + tg.protein + '<small> جم</small></div></div>' +
            '<div class="stat"><div class="k">مية</div><div class="v">' + tg.water + '<small> لتر</small></div></div>' +
            '</div>' +
            '<div class="card mt"><h3>' + esc(d.name) + '</h3><div class="small" style="color:var(--muted);margin-bottom:8px">' + esc(d.tag) + '</div>' +
            '<p>' + esc(d.summary) + '</p>' +
            '<div class="list">' + d.rules.map(function (r) { return '<div class="item"><span class="ico">•</span><div class="d">' + esc(r) + '</div></div>'; }).join('') + '</div>' +
            (tg.notes.length ? '<div class="callout note" style="margin-top:10px">' + tg.notes.map(esc).join('<br>') + '</div>' : '') +
            '</div>' +
            '<div class="card"><h3>قالب اليوم</h3>' + dayTemplate +
            '<div class="small" style="color:var(--muted)">الكميات مضروبة في ' + plan.diet.multText + ' عشان توصل لـ ' + tg.kcal + ' سعرة. لو الشبع مش كفاية، زوّد خضار مش نشويات.</div></div>' +
            '<div class="card"><h3>جدول الأسبوع</h3><div class="list">' + weekRows + '</div>' +
            '<div class="small" style="color:var(--muted);margin-top:8px">ده مثال. المهم القالب والكميات، مش الأسماء.</div></div>' +
            '<div class="callout note"><b>متحرمش نفسك للأبد</b>مفيش أكل حرام. فيه أكل كل يوم، وأكل مرة في الأسبوع. الحرمان هو اللي بيخلي الناس تسيب الخطة.</div>';
    }

    function tabDev(user, plan) {
        var lvl = Engine.xpFor(user);
        var st = streakOf(user);
        var next = DATA.levelsXP.filter(function (l) { return l.min > lvl.xp; })[0];
        var pct = next ? Math.min(100, Math.round((lvl.xp / next.min) * 100)) : 100;

        var phases = plan.phases.length
            ? '<div class="card"><h3>مراحل الخطة</h3><div class="list">' + plan.phases.map(function (ph, i) {
                return '<div class="item"><div><div class="n">' + (i + 1) + '. ' + esc(ph.name) + '</div><div class="d">' + esc(ph.detail) + '</div></div></div>';
            }).join('') + '</div><div class="small" style="color:var(--muted);margin-top:8px">الأرقام بتتظبط على حسب قياساتك، مش على جدول ثابت.</div></div>'
            : '';

        return '<div class="card"><h3>مستواك</h3>' +
            '<div style="display:flex;justify-content:space-between;font-size:.9rem"><b>' + esc(lvl.name) + '</b><span style="color:var(--muted)">' + lvl.xp + (next ? ' من ' + next.min : '') + ' نقطة</span></div>' +
            '<div class="progress-bar" style="margin:8px 0"><span style="width:' + pct + '%"></span></div>' +
            '<div class="grid two mt">' +
            '<div class="stat"><div class="k">أيام متتابعة</div><div class="v">' + st + '</div></div>' +
            '<div class="stat"><div class="k">تمارين مسجلة</div><div class="v">' + (user.stats.sessions || 0) + '</div></div>' +
            '</div>' +
            '<div class="small" style="color:var(--muted);margin-top:10px">بتاخد نقط على: تمرين مسجل (2)، قياس مسجل (2)، يوم عادات كامل (1).</div></div>' +
            phases +
            '<div class="card"><h3>عاداتك</h3>' + plan.habits.map(function (h) {
                return '<div class="item"><span class="ico">•</span><div><div class="n">' + esc(h.name) + '</div><div class="d">' + esc(h.detail) + '</div></div></div>';
            }).join('') + '</div>' +
            '<div class="callout note"><b>مراجعة أسبوعية</b>سطر واحد في آخر الأسبوع: إيه اللي نفع، وإيه اللي تعّبك. ده أهم جزء في التطور.</div>';
    }

    /* ---------- التقدم ---------- */
    function viewProgress(user) {
        var gate = Engine.safety(user.profile);
        var m = Engine.measureAnalysis(user.measurements);
        var due = measurementDue(user);
        var last = user.measurements.length ? user.measurements[user.measurements.length - 1] : null;

        var rows = (m.rows || []).map(function (r) {
            function d(v) { return v == null ? '—' : (v > 0 ? '+' + v : String(v)); }
            return '<tr><td>' + esc(r.name) + '</td><td class="num">' + (r.last || '—') + '</td><td class="num">' + d(r.vsPrev) + '</td><td class="num">' + d(r.vs4w) + '</td><td class="num">' + d(r.vsFirst) + '</td></tr>';
        }).join('');

        var history = user.measurements.slice().reverse().slice(0, 8).map(function (x) {
            return '<div class="item"><div><div class="n">' + esc(fmtDate(x.date)) + '</div><div class="d">وسط ' + esc(x.waist || '—') + ' · صدر ' + esc(x.chest || '—') + ' · أرداف ' + esc(x.hips || '—') + ' · ذراع ' + esc(x.arm || '—') + ' · فخذ ' + esc(x.thigh || '—') + '</div></div></div>';
        }).join('');

        var sessions = user.sessions.slice().reverse().slice(0, 8).map(function (s) {
            return '<div class="item"><div><div class="n">' + esc(fmtDate(s.date)) + ' · ' + esc(DATA.tracks[s.track] ? DATA.tracks[s.track].name : s.track) + '</div><div class="d">' + esc(s.feedback === 'easy' ? 'كان سهل' : s.feedback === 'hard' ? 'كان صعب' : 'كان مناسب') + '</div></div></div>';
        }).join('');

        return '<div style="padding-top:16px"></div>' +
            '<h1>التقدم</h1>' +
            (due.due ? '<div class="callout note"><b>معاد القياس</b>' + esc(due.text) + '</div>' : '') +
            '<div class="card"><h3>قياس جديد</h3>' +
            '<form id="measureForm">' +
            '<div class="field"><label for="m-date">التاريخ</label><input id="m-date" type="date" value="' + isoDate(new Date()) + '" required></div>' +
            '<div class="row2">' +
            '<div class="field"><label for="m-waist">الوسط (سم)</label><input id="m-waist" type="number" step="0.1" min="30" max="200" value="' + (last ? last.waist : '') + '"></div>' +
            '<div class="field"><label for="m-chest">الصدر (سم)</label><input id="m-chest" type="number" step="0.1" min="30" max="200" value="' + (last ? last.chest : '') + '"></div>' +
            '</div><div class="row2">' +
            '<div class="field"><label for="m-hips">الأرداف (سم)</label><input id="m-hips" type="number" step="0.1" min="30" max="200" value="' + (last ? last.hips : '') + '"></div>' +
            '<div class="field"><label for="m-arm">الذراع (سم)</label><input id="m-arm" type="number" step="0.1" min="10" max="80" value="' + (last ? last.arm : '') + '"></div>' +
            '</div><div class="row2">' +
            '<div class="field"><label for="m-thigh">الفخذ (سم)</label><input id="m-thigh" type="number" step="0.1" min="20" max="120" value="' + (last ? last.thigh : '') + '"></div>' +
            '<div class="field" style="display:flex;align-items:flex-end"><button class="btn block" type="submit">سجل القياس</button></div>' +
            '</div>' +
            '<div class="hint">نفس الوقت ونفس الوقفة كل مرة. الوسط عند السرة، الشريط مشدود بالراحة.</div>' +
            '</form></div>' +

            (m.count ? '<div class="card"><h3>آخر تحليل</h3><table><thead><tr><th>القياس</th><th>آخر</th><th>قبله</th><th>4 أسابيع</th><th>أول قياس</th></tr></thead><tbody>' + rows + '</tbody></table>' +
                (!gate.blocked && m.advice.length ? '<div class="callout note" style="margin-top:12px">' + m.advice.map(esc).join('<br>') + '</div>' : '') + '</div>' : '') +

            '<div class="card"><h3>سجل القياسات</h3>' + (history || '<div class="small" style="color:var(--muted)">لسه مفيش قياسات.</div>') + '</div>' +
            '<div class="card"><h3>آخر التمارين</h3>' + (sessions || '<div class="small" style="color:var(--muted)">لسه مفيش تمارين مسجلة.</div>') + '</div>';
    }

    /* ---------- الحساب ---------- */
    function viewAccount(user) {
        var p = user.profile;
        return '<div style="padding-top:16px"></div>' +
            '<h1>حسابي</h1>' +
            '<div class="card"><h3>' + esc(p.name) + '</h3>' +
            '<div class="small" style="color:var(--muted)">' + esc(user.username) + ' · من ' + esc(fmtDate(user.createdAt)) + '</div>' +
            '<div class="grid two mt">' +
            '<div class="stat"><div class="k">الوزن</div><div class="v">' + p.weight + '<small> كجم</small></div></div>' +
            '<div class="stat"><div class="k">الطول</div><div class="v">' + p.height + '<small> سم</small></div></div>' +
            '</div>' +
            '<div class="chips mt"><a class="btn small subtle" href="#/onboarding">تعديل بياناتي</a></div></div>' +

            '<div class="card"><h3>بياناتك</h3>' +
            '<p class="small" style="color:var(--muted)">الحساب والبيانات على الجهاز ده بس (متصفح واحد). نسخة احتياطية تقدر تنزلها ملف.</p>' +
            '<div class="chips"><button class="btn small ghost" id="exportBtn">نزّل نسخة من بياناتي</button></div>' +
            '</div>' +

            '<div class="card"><h3>الأمان والخصوصية</h3>' +
            '<p class="small" style="color:var(--muted)">' + esc(DATA.disclaimer) + '</p>' +
            '<div class="small" style="color:var(--muted)">كلمة السر متخزنة مشفرة (PBKDF2)، بس الجهاز نفسه هو اللي بيحفظ كل حاجة. أي حد يفتح المتصفح ده يقدر يشوف بياناتك.</div>' +
            '</div>' +

            '<div class="card"><h3>الخروج والحذف</h3>' +
            '<div class="chips"><button class="btn small ghost" id="logoutBtn">تسجيل الخروج</button>' +
            '<button class="btn small danger" id="deleteBtn">احذف حسابي من الجهاز</button></div></div>' +
            '<div class="footer">خطط · نسخة أولى · ديسمبر 2026</div>';
    }

    /* ================= مساعدات العرض ================= */
    function measurementDue(user) {
        var list = user.measurements || [];
        if (!list.length) return { due: true, text: 'لسه مسجلتش قياس. أول قياس هو النقطة اللي بنقارن بيها، فخده الأسبوع ده.' };
        var last = new Date(list[list.length - 1].date + 'T12:00:00');
        var days = Math.floor((Date.now() - last.getTime()) / 86400000);
        if (days >= 13) return { due: true, text: 'آخر قياس كان من ' + days + ' يوم. القياس كل أسبوعين: نفس اليوم ونفس الوقت ونفس الوقفة.' };
        return { due: false, text: '' };
    }

    function streakOf(user) {
        var n = 0, d = new Date();
        for (var i = 0; i < 400; i++) {
            var day = isoDate(d);
            var h = user.habits[day] || {};
            var count = Object.keys(h).filter(function (k) { return h[k]; }).length;
            if (count >= 5) n++;
            else if (i > 0) break;
            d = new Date(d.getTime() - 86400000);
        }
        return n;
    }

    /* ================= الأحداث ================= */
    function bind(user) {
        document.querySelectorAll('[data-auth]').forEach(function (b) {
            b.addEventListener('click', function () {
                state.authMode = b.getAttribute('data-auth');
                render();
            });
        });

        var authForm = $('#authForm');
        if (authForm) {
            authForm.addEventListener('submit', function (e) {
                e.preventDefault();
                var err = $('#authErr');
                err.classList.add('hidden');
                var user2 = $('#f-user').value, pass = $('#f-pass').value;
                var p = state.authMode === 'login'
                    ? login(user2, pass)
                    : signup($('#f-name').value, user2, pass);
                p.then(function () {
                    state.toast = state.authMode === 'login' ? '' : 'الحساب اتعمل. كمّل بياناتك.';
                    go('app');
                    render();
                }).catch(function (msg) {
                    err.textContent = String(msg);
                    err.classList.remove('hidden');
                });
            });
        }

        var profileForm = $('#profileForm');
        if (profileForm) {
            var tracks = (user && user.profile && user.profile.tracks) ? user.profile.tracks.slice() : ['strength', 'endurance'];
            document.querySelectorAll('[data-track]').forEach(function (chip) {
                chip.addEventListener('click', function () {
                    var k = chip.getAttribute('data-track');
                    var i = tracks.indexOf(k);
                    if (i === -1) tracks.push(k); else tracks.splice(i, 1);
                    chip.classList.toggle('on');
                });
            });
            profileForm.addEventListener('submit', function (e) {
                e.preventDefault();
                if (!tracks.length) tracks = ['strength'];
                var conds = [];
                document.querySelectorAll('[data-cond]').forEach(function (c) {
                    if (c.checked) conds.push(c.getAttribute('data-cond'));
                });
                var profile = {
                    name: $('#p-name').value.trim(),
                    sex: $('#p-sex').value,
                    age: Number($('#p-age').value),
                    height: Number($('#p-height').value),
                    weight: Number($('#p-weight').value),
                    goal: $('#p-goal').value,
                    activity: $('#p-activity').value,
                    daysPerWeek: Number($('#p-days').value),
                    diet: $('#p-diet').value,
                    tracks: tracks,
                    conditions: conds
                };
                user.profile = profile;
                user.name = profile.name || user.name;
                saveUser();
                state.toast = 'خطتك اتظبطت على بياناتك.';
                go('app');
                render();
            });
        }

        document.querySelectorAll('[data-tab]').forEach(function (b) {
            b.addEventListener('click', function () {
                state.planTab = b.getAttribute('data-tab');
                render();
            });
        });

        document.querySelectorAll('[data-fb]').forEach(function (b) {
            b.addEventListener('click', function () {
                var track = b.getAttribute('data-track');
                var fb = b.getAttribute('data-fb');
                user.sessions.push({ date: isoDate(new Date()), track: track, feedback: fb });
                user.stats.sessions = (user.stats.sessions || 0) + 1;
                var msg = Engine.applyFeedback(user, track, fb);
                saveUser();
                state.toast = msg;
                render();
            });
        });

        document.querySelectorAll('[data-habit]').forEach(function (c) {
            c.addEventListener('change', function () {
                var day = isoDate(new Date());
                user.habits[day] = user.habits[day] || {};
                user.habits[day][c.getAttribute('data-habit')] = c.checked;
                var s = streakOf(user);
                if (s > (user.stats.streakBest || 0)) user.stats.streakBest = s;
                saveUser();
            });
        });

        var mf = $('#measureForm');
        if (mf) {
            mf.addEventListener('submit', function (e) {
                e.preventDefault();
                var rec = {
                    date: $('#m-date').value || isoDate(new Date()),
                    waist: Number($('#m-waist').value) || null,
                    chest: Number($('#m-chest').value) || null,
                    hips: Number($('#m-hips').value) || null,
                    arm: Number($('#m-arm').value) || null,
                    thigh: Number($('#m-thigh').value) || null
                };
                if (!rec.waist && !rec.chest && !rec.hips && !rec.arm && !rec.thigh) {
                    state.toast = 'محتاج رقم واحد على الأقل.';
                    render();
                    return;
                }
                user.measurements = user.measurements.filter(function (x) { return x.date !== rec.date; });
                user.measurements.push(rec);
                user.measurements.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
                user.stats.measures = user.measurements.length;
                saveUser();
                state.toast = 'القياس اتسجل.';
                render();
            });
        }

        var exp = $('#exportBtn');
        if (exp) {
            exp.addEventListener('click', function () {
                var blob = new Blob([JSON.stringify(user, null, 2)], { type: 'application/json' });
                var a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = 'my-plan-' + user.username + '.json';
                a.click();
                setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
            });
        }

        var lo = $('#logoutBtn');
        if (lo) {
            lo.addEventListener('click', function () {
                state.db.session = null;
                saveDb();
                state.user = null;
                location.hash = '#/';
                render();
            });
        }

        var del = $('#deleteBtn');
        if (del) {
            del.addEventListener('click', function () {
                if (!window.confirm('هتحذف حسابك وكل بياناتك من الجهاز ده. متأكد؟')) return;
                delete state.db.users[user.username];
                state.db.session = null;
                saveDb();
                state.user = null;
                location.hash = '#/';
                render();
            });
        }
    }

    /* ================= وضع التجربة ================= */
    function startDemo(kind) {
        var today = new Date();
        function back(n) { return isoDate(new Date(today.getTime() - n * 86400000)); }
        var profile = {
            name: 'أحمد', sex: 'male', age: 28, height: 175, weight: 95,
            goal: 'lose', activity: 'light', daysPerWeek: 3,
            tracks: ['strength', 'endurance', 'martial'], diet: 'balanced', conditions: []
        };
        if (kind === 'blocked') {
            profile = { name: 'سارة', sex: 'female', age: 31, height: 163, weight: 79, goal: 'lose', activity: 'light', daysPerWeek: 3, tracks: ['strength', 'endurance'], diet: 'balanced', conditions: ['pregnant'] };
        } else if (kind === 'heart') {
            profile.conditions = ['heart'];
        } else if (kind === 'kidney') {
            profile.conditions = ['kidney'];
        } else if (kind === 'joint') {
            profile.conditions = ['joint'];
        }
        state.demo = true;
        state.user = {
            username: 'demo',
            name: profile.name,
            createdAt: back(40),
            profile: profile,
            measurements: [
                { date: back(28), waist: 108, chest: 106, hips: 112, arm: 35, thigh: 60 },
                { date: back(14), waist: 105.5, chest: 105, hips: 110, arm: 35, thigh: 60.5 },
                { date: back(1), waist: 103, chest: 104, hips: 108, arm: 35.5, thigh: 61 }
            ],
            sessions: [
                { date: back(3), track: 'strength', feedback: 'ok' },
                { date: back(5), track: 'endurance', feedback: 'easy' },
                { date: back(7), track: 'martial', feedback: 'ok' }
            ],
            habits: (function () {
                var h = {};
                [1, 2, 3, 4].forEach(function (n) {
                    var d = back(n);
                    h[d] = { water: true, steps: true, protein: true, veg: true, sleep: true, nosugar: n !== 2, train: n === 1 || n === 3, review: false };
                });
                return h;
            })(),
            progress: {}, stats: { sessions: 9, measures: 3, streakBest: 4 }
        };
        if (!/^#\//.test(location.hash) || location.hash === '#/') go('app');
        render();
    }

    /* ================= تشغيل ================= */
    function boot() {
        state.db = loadDb();
        window.addEventListener('hashchange', render);
        var dm = /[?&]demo=([a-z0-9]+)/.exec(location.search);
        if (dm) { startDemo(dm[1] === '1' ? 'normal' : dm[1]); return; }
        if (!location.hash) location.hash = '#/';
        state.user = currentUser();
        render();
    }

    window.addEventListener('error', function (e) {
        document.body.setAttribute('data-js-error', (e && e.message) || 'error');
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
