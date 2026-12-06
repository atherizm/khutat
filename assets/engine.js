/* محرك الحسابات: سعرات، خطة، جدول أسبوعي، تقدم، وتحليل القياسات.
   من غير DOM، عشان يتختبر في Node ويتستخدم في المتصفح. */

const Engine = (function () {
    'use strict';

    const DAYS = ['السبت', 'الأحد', 'الاتنين', 'الثلاثاء', 'الأربع', 'الخميس', 'الجمعة'];

    const ACTIVITY = {
        sedentary: { label: 'قاعد معظم اليوم', mult: 1.2, steps: 6000 },
        light: { label: 'مشي خفيف 1-2 يوم', mult: 1.375, steps: 8000 },
        moderate: { label: 'مشي أو حركة 3-4 أيام', mult: 1.55, steps: 9000 },
        active: { label: 'حركة كتير أو شغل بدني', mult: 1.725, steps: 10000 }
    };

    const GOALS = {
        lose: { label: 'نزول دهون', deficit: 0.18 },
        muscle: { label: 'زيادة عضل', surplus: 0.08 },
        endurance: { label: 'تحمل ولياقة', adjust: 0 },
        health: { label: 'صحة عامة وانتظام', adjust: 0 }
    };

    function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
    function round(v, step) { step = step || 1; return Math.round(v / step) * step; }
    function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

    function bmi(weightKg, heightCm) {
        const h = num(heightCm) / 100;
        if (!h) return 0;
        return num(weightKg) / (h * h);
    }

    function weightAtBMI(targetBMI, heightCm) {
        const h = num(heightCm) / 100;
        return targetBMI * h * h;
    }

    function bmr(p) {
        const w = num(p.weight), h = num(p.height), a = num(p.age);
        if (!w || !h || !a) return 0;
        const base = 10 * w + 6.25 * h - 5 * a;
        return p.sex === 'female' ? base - 161 : base + 5;
    }

    function tdee(p) {
        const act = ACTIVITY[p.activity] || ACTIVITY.light;
        return bmr(p) * act.mult;
    }

    /* ---- بوابة الأمان: بتمنع المخرجات اللي عليها خطر، مش بس تحذر ---- */
    function safety(p) {
        const reasons = [];
        const warnings = [];
        const b = bmi(p.weight, p.height);
        const cond = Array.isArray(p.conditions) ? p.conditions : [];
        function has(k) { return cond.indexOf(k) !== -1; }
        const allow = { diet: true, training: true, protein: true, water: true, martial: true, advanced: true };

        if (num(p.age) && num(p.age) < 16) {
            reasons.push('الموقع ده مش للأطفال وتحت 16 سنة. نمو الجسم في السن ده محتاج متابعة دكتور تغذية.');
        }
        if (has('pregnant')) {
            reasons.push('الحمل والرضاعة محتاجين متابعة دكتور تغذية، ومش وقت نزول وزن ولا صيام.');
        }
        if (has('eating')) {
            reasons.push('لو عندك تاريخ مع اضطراب أكل، خطة السعرات لوحدها مش مناسبة. كلم مختص أول.');
        }
        if (b && b < 18.5) {
            reasons.push('مؤشر كتلة جسمك أقل من الطبيعي، فمفيش نزول وزن هنا. كلم دكتور أو أخصائي تغذية.');
        }

        const blocked = reasons.length > 0;
        if (blocked) {
            allow.diet = false; allow.training = false; allow.protein = false;
            allow.water = false; allow.martial = false; allow.advanced = false;
        } else {
            if (has('heart')) {
                warnings.push('عندك مشكلة قلب أو ضغط: التمرين موقوف هنا لحد موافقة الدكتور، وامشي على تعليماته.');
                allow.training = false; allow.martial = false; allow.advanced = false;
            }
            if (has('diabetes')) {
                warnings.push('عندك سكر: جرعات الدوا بتتغير مع نزول الوزن. كلم دكتورك، ومتستخدمش نظام الصيام.');
            }
            if (has('kidney')) {
                warnings.push('عندك مشكلة كلى أو كبد: السعرات والبروتين والمية لازم يحددهم الدكتور، فمش بنحسبهم هنا.');
                allow.diet = false; allow.protein = false; allow.water = false;
            }
            if (has('joint')) {
                warnings.push('عندك ألم مفاصل: التمرين هنا على مستوى البداية بس (كرسي وحيطة ومشي)، ومن غير فنون قتالية.');
                allow.martial = false; allow.advanced = false;
            }
        }
        if (b >= 40) {
            warnings.push('مؤشر كتلة جسمك عالي جدًا. اعمل كشف بسيط (ضغط، سكر صايم، دهون الدم) قبل ما تبدأ، وخلي التمرين مشي في الأول.');
        }
        if (num(p.age) >= 65) {
            warnings.push('فوق 65 سنة: ابدأ بمشي وحركات توازن، وكلم دكتور قبل أي شدة.');
        }
        return { blocked: blocked, reasons: reasons, warnings: warnings, bmi: b, allow: allow };
    }

    /* ---- الأهداف اليومية (بتحترم بوابة الأمان) ---- */
    function targets(p) {
        const s = safety(p);
        const b = s.bmi;
        const act = ACTIVITY[p.activity] || ACTIVITY.light;
        const goal = GOALS[p.goal] || GOALS.health;
        const t = tdee(p);
        let kcal = null, deficitPct = 0, protein = null, water = null, steps = null;
        const notes = [];

        if (s.allow.diet) {
            kcal = t;
            if (goal.deficit) {
                const raw = t * (1 - goal.deficit);
                const floor = p.sex === 'female' ? 1400 : 1600;
                kcal = Math.max(raw, floor);
                deficitPct = Math.round((1 - kcal / t) * 100);
                if (raw < floor) {
                    notes.push('حسبنا أقل سعرات مسموحة (' + floor + ' سعرة) بدل النزول الحاد، عشان الجسم ميخسرش عضل.');
                }
            } else if (goal.surplus) {
                kcal = t * (1 + goal.surplus);
                notes.push('زيادة بسيطة 8% بس، عشان الزيادة الكبيرة بتتحول دهون.');
            }
            kcal = Math.round(kcal / 10) * 10;
        } else if (s.blocked) {
            notes.push('مفيش سعرات ولا خطة أكل هنا. السبب فوق، والخطوة الجاية إنك تكلم دكتور أو أخصائي تغذية.');
        } else {
            notes.push('السعرات والبروتين والمية مش محسوبين هنا، لأن الدكتور هو اللي بيحددهم في حالتك.');
        }

        if (s.allow.protein) {
            let refWeight = num(p.weight);
            if (b > 30) refWeight = weightAtBMI(27, p.height);
            protein = round(refWeight * (p.goal === 'muscle' ? 1.8 : 1.6), 5);
        }
        if (s.allow.water) water = clamp(round(num(p.weight) * 0.03, 0.25), 2, 4.5);
        if (s.allow.training) steps = act.steps;

        return {
            bmi: Math.round(b * 10) / 10,
            bmr: s.allow.diet ? Math.round(bmr(p)) : null,
            tdee: s.allow.diet ? Math.round(t) : null,
            kcal: kcal,
            deficitPct: deficitPct,
            protein: protein,
            water: water,
            steps: steps,
            blocked: s.blocked,
            allow: s.allow,
            reasons: s.reasons,
            warnings: s.warnings,
            notes: notes
        };
    }

    /* ---- اختيار النظام الغذائي مع بوابة الأمان ---- */
    function pickDiet(p, tg) {
        let key = p.diet || 'balanced';
        if (tg.blocked && (key === 'fasting' || key === 'lowcarb')) key = 'balanced';
        const cond = Array.isArray(p.conditions) ? p.conditions : [];
        if (cond.indexOf('diabetes') !== -1 && key === 'fasting') key = 'balanced';
        return key;
    }

    /* ---- الجدول الأسبوعي ---- */
    function schedule(p) {
        const gate = safety(p);
        if (!gate.allow.training) return null;
        let chosen = (p.tracks && p.tracks.length ? p.tracks : ['strength', 'endurance']).slice().filter(function (k) {
            if (!DATA.tracks[k]) return false;
            if (k === 'martial' && !gate.allow.martial) return false;
            return true;
        });
        if (!chosen.length) chosen = ['strength'];
        const perWeek = clamp(num(p.daysPerWeek) || 3, 2, 6);
        const map = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 2, 4, 6], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
        const trainIdx = map[perWeek] || map[3];

        const week = [];
        let ti = 0;
        for (let i = 0; i < 7; i++) {
            const isTrain = trainIdx.indexOf(i) !== -1;
            if (isTrain) {
                const track = chosen[ti % chosen.length];
                ti++;
                week.push({ day: DAYS[i], index: i, type: 'session', track: track, label: DATA.tracks[track].name });
            } else {
                week.push({ day: DAYS[i], index: i, type: 'rest', label: 'راحة' });
            }
        }

        // المشي: يوم طويل ويوم خفيف في أيام الراحة
        const restDays = week.filter(function (d) { return d.type === 'rest'; });
        if (restDays.length) {
            const longDay = restDays[0];
            longDay.type = 'walk';
            longDay.label = 'مشي طويل';
            longDay.detail = 'من 45 دقيقة لساعة، بإيقاع مريح';
            if (restDays.length > 1) {
                const easy = restDays[restDays.length - 1];
                easy.type = 'walk';
                easy.label = 'مشي خفيف';
                easy.detail = '20 لـ 30 دقيقة';
            }
        }
        // يوم راحة كامل على الأقل
        if (!week.some(function (d) { return d.type === 'rest'; })) {
            const last = week[week.length - 1];
            last.type = 'rest';
            last.label = 'راحة';
            delete last.track;
            delete last.detail;
        }
        return week;
    }

    /* ---- مستوى المسار والعدد الفعلي ---- */
    function trackState(profile, trackKey) {
        const prog = (profile.progress && profile.progress[trackKey]) || {};
        return {
            level: clamp(num(prog.level), 0, DATA.tracks[trackKey].levels.length - 1),
            _raw: num(prog.level),
            bump: num(prog.bump),
            easy: num(prog.easy),
            hard: num(prog.hard),
            sessions: num(prog.sessions)
        };
    }

    function maxLevelIndex(profile, trackKey) {
        const gate = safety(profile);
        if (!gate.allow.advanced) return 0;
        return DATA.tracks[trackKey].levels.length - 1;
    }

    function sessionFor(profile, trackKey) {
        const gate = safety(profile);
        if (!gate.allow.training) return null;
        if (trackKey === 'martial' && !gate.allow.martial) return null;
        if (!DATA.tracks[trackKey]) return null;
        const st = trackState(profile, trackKey);
        const level = Math.min(st.level, maxLevelIndex(profile, trackKey));
        const lvl = DATA.tracks[trackKey].levels[level];
        return {
            track: trackKey,
            title: lvl.title,
            note: lvl.note,
            level: level + 1,
            exercises: lvl.exercises.map(function (ex) {
                return {
                    name: ex.name,
                    sets: ex.sets,
                    reps: Math.min(ex.top, ex.reps + st.bump),
                    unit: ex.unit,
                    text: ex.sets + ' × ' + Math.min(ex.top, ex.reps + st.bump) + ' ' + ex.unit
                };
            })
        };
    }

    /* feedback: easy | ok | hard */
    function applyFeedback(profile, trackKey, feedback) {
        const st = trackState(profile, trackKey);
        const maxLevel = DATA.tracks[trackKey].levels.length - 1;
        let msg = '';

        st.sessions += 1;
        if (feedback === 'easy') {
            st.easy += 1;
            st.hard = 0;
            if (st.easy >= 2) {
                st.easy = 0;
                const lvl = DATA.tracks[trackKey].levels[st.level];
                const topBump = Math.min.apply(null, lvl.exercises.map(function (e) { return e.top - e.reps; }));
                if (st.bump < topBump) {
                    st.bump += 1;
                    msg = 'زوّدنا عدد واحد في تمارين المسار. كمّل بنفس الشكل.';
                } else if (st.level < Math.min(maxLevel, maxLevelIndex(profile, trackKey))) {
                    st.level += 1;
                    st.bump = 0;
                    msg = 'وصلت للمستوى اللي بعده في ' + DATA.tracks[trackKey].name + '. مبروك.';
                } else {
                    msg = 'إنت في أعلى مستوى هنا. ثبّت الشكل، وجرب تشيل شدة شوية.';
                }
            } else {
                msg = 'تمام. لو حسيت إنه سهل تاني، هنزوّد.';
            }
        } else if (feedback === 'hard') {
            st.hard += 1;
            st.easy = 0;
            if (st.hard >= 2) {
                st.hard = 0;
                if (st.bump > 0) { st.bump -= 1; msg = 'نزّلنا العدد شوية. الشكل أهم من الرقم.'; }
                else if (st.level > 0) { st.level -= 1; msg = 'رجعناك مستوى لورا، وده مش تراجع، ده تثبيت.'; }
                else { msg = 'خد راحة يوم زيادة، وارجع بنفس المستوى.'; }
            } else {
                msg = 'لو تعبان، خد راحة يوم وارجع. متزودش الشدة عشان تلحق.';
            }
        } else {
            st.easy = 0;
            st.hard = 0;
            msg = 'تمام، كمّل كده أسبوعين وبعدها هنشوف الزيادة.';
        }

        profile.progress = profile.progress || {};
        profile.progress[trackKey] = st;
        return msg;
    }

    /* ---- تحليل القياسات ---- */
    function measureAnalysis(history) {
        const h = (history || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        if (h.length === 0) return { count: 0, message: 'لسه مفيش قياسات. أول قياس يبقى النقطة اللي بنقارن بيها.', advice: [] };
        const last = h[h.length - 1];
        const prev = h.length > 1 ? h[h.length - 2] : null;
        const twoBack = h.length > 2 ? h[h.length - 3] : null;
        const first = h[0];
        const fields = [
            { key: 'waist', name: 'الوسط' },
            { key: 'chest', name: 'الصدر' },
            { key: 'hips', name: 'الأرداف' },
            { key: 'arm', name: 'الذراع' },
            { key: 'thigh', name: 'الفخذ' }
        ];

        function delta(a, b, key) {
            if (!a || !b) return null;
            const x = num(a[key]), y = num(b[key]);
            if (!x || !y) return null;
            return Math.round((y - x) * 10) / 10;
        }

        const rows = fields.map(function (f) {
            return {
                name: f.name,
                last: last[f.key] || null,
                vsPrev: delta(prev, last, f.key),
                vs4w: delta(twoBack, last, f.key),
                vsFirst: delta(first, last, f.key)
            };
        });

        const waist4w = (rows[0] || {}).vs4w;
        const advice = [];
        if (twoBack && waist4w !== null) {
            if (waist4w <= -1.5) advice.push('الوسط نزل ' + Math.abs(waist4w) + ' سم في 4 أسابيع. ده إيقاع كويس، كمّل زي ما إنت.');
            else if (waist4w >= 1.5) advice.push('الوسط زاد ' + waist4w + ' سم في 4 أسابيع. راجع الكميات والملح، وابعت أكل أسبوع.');
            else advice.push('الوسط ثابت تقريبًا في 4 أسابيع. قلل النشويات ربع وزوّد المشي 10 دقايق، وبعد أسبوعين شوف.');
        } else if (prev) {
            const w2 = (rows[0] || {}).vsPrev;
            if (w2 !== null && Math.abs(w2) >= 1) advice.push('أول مقارنة: الوسط اتغير ' + w2 + ' سم. قارن بقياسين (4 أسابيع) مش بقياس واحد.');
        }
        const arm = rows[3] || {}, thigh = rows[4] || {};
        if (arm.vs4w > 0.5 || thigh.vs4w > 0.5) advice.push('الذراع أو الفخذ زاد شوية. ممكن يكون عضل من التمرين، بص على الوسط والهدوم مش الرقم لوحده.');
        const waistNow = (rows[0] || {}).vsPrev;
        if (waistNow !== null && waistNow <= -4) advice.push('نزلت قوي في قياس واحد. راجع إنك قست نفس المكان وبنفس الشد قبل ما تفرح أو تتحبط.');
        if (h.length >= 3) {
            const three = [h[h.length - 1], h[h.length - 2], h[h.length - 3]].map(function (x) { return num(x.waist); });
            if (three.every(function (v) { return v > 0; }) && Math.abs(three[0] - three[2]) < 0.6) {
                advice.push('3 قياسات مفيش فيهم تغيير (6 أسابيع). وقتها بنشوف الأكل والتمرين والنوم بالتفصيل، ولو مستمر كلم أخصائي تغذية.');
            }
        }
        return { count: h.length, last: last, rows: rows, advice: advice };
    }

    /* ---- XP والمستوى ---- */
    function xpFor(profile) {
        let xp = 0;
        const s = profile.stats || {};
        xp += num(s.sessions) * 2;
        xp += num(s.measures) * 2;
        xp += num(s.streakBest) * 1;
        xp += Object.keys(profile.habits || {}).length ? Object.values(profile.habits).filter(Boolean).length : 0;
        let name = DATA.levelsXP[0].name;
        DATA.levelsXP.forEach(function (l) { if (xp >= l.min) name = l.name; });
        return { xp: xp, name: name };
    }

    function dietPlan(profile, tg) {
        if (!tg || !tg.allow || !tg.allow.diet) return null;
        const key = pickDiet(profile, tg);
        const diet = DATA.diets[key];
        const mult = Math.round((tg.kcal / 2000) * 4) / 4;
        return { key: key, diet: diet, mult: mult, multText: '×' + mult.toFixed(2).replace(/0$/, '') };
    }

    function allowedHabits(gate) {
        return DATA.habits.filter(function (h) {
            if (h.id === 'train' || h.id === 'steps') return gate.allow.training;
            if (h.id === 'water' || h.id === 'protein') return gate.allow.diet;
            return true;
        });
    }

    function buildPlan(profile) {
        const gate = safety(profile);
        const tg = targets(profile);
        const tracks = (profile.tracks && profile.tracks.length ? profile.tracks : ['strength', 'endurance'])
            .filter(function (k) {
                if (!DATA.tracks[k]) return false;
                if (k === 'martial' && !gate.allow.martial) return false;
                return true;
            });
        return {
            safety: gate,
            targets: tg,
            diet: gate.allow.diet ? dietPlan(profile, tg) : null,
            week: gate.allow.training ? schedule(profile) : null,
            tracks: tracks.length ? tracks : ['strength'],
            phases: gate.allow.training ? DATA.phases : [],
            habits: allowedHabits(gate)
        };
    }

    return {
        DAYS: DAYS,
        ACTIVITY: ACTIVITY,
        GOALS: GOALS,
        bmi: bmi,
        bmr: bmr,
        tdee: tdee,
        safety: safety,
        targets: targets,
        schedule: schedule,
        sessionFor: sessionFor,
        trackState: trackState,
        applyFeedback: applyFeedback,
        measureAnalysis: measureAnalysis,
        maxLevelIndex: maxLevelIndex,
        allowedHabits: allowedHabits,
        xpFor: xpFor,
        dietPlan: dietPlan,
        buildPlan: buildPlan
    };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Engine; }
