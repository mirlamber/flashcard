/**
 * COLLE ICI L'URL /exec DE TON APPLICATION WEB GOOGLE APPS SCRIPT
 */
const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxjQNwvruJ1L4eeTqJEhtjNoz6jozPEdJOL65qkyV6k4dUM6PscDSB6IA0rW_-mVWfmSw/exec';

const SUBJECT_THEMES = {
    indigo: {
        gradient: 'from-indigo-600 via-indigo-700 to-blue-800',
        badge: 'bg-indigo-100 text-indigo-700',
        text: 'text-indigo-600',
        border: 'border-indigo-200',
        softBg: 'bg-indigo-50',
        btn: 'bg-indigo-600 hover:bg-indigo-700 text-white'
    },
    emerald: {
        gradient: 'from-emerald-600 via-teal-700 to-cyan-800',
        badge: 'bg-emerald-100 text-emerald-700',
        text: 'text-emerald-600',
        border: 'border-emerald-200',
        softBg: 'bg-emerald-50',
        btn: 'bg-emerald-600 hover:bg-emerald-700 text-white'
    }
};

const DEFAULT_1ERE_EXTRA_SECTIONS = [
    {
        id: 'strategies',
        title: 'Les stratégies',
        description: 'Révisions ciblées sur les stratégies des organisations.',
        cards: []
    },
    {
        id: 'osc-publiques',
        title: 'Les OSC / Les organisations publiques',
        description: 'Révisions ciblées sur les organisations de la société civile et les organisations publiques.',
        cards: []
    }
];

const EMPTY_CURRICULUM = [
    {
        id: 'mgt-1ere',
        title: 'Management 1ère',
        shortTitle: 'Management 1ère',
        level: '1ère STMG',
        color: 'indigo',
        flat: true,
        description: 'Révisions sur l’ensemble de l’année de Management 1ère STMG.',
        cards: [],
        extraSections: JSON.parse(JSON.stringify(DEFAULT_1ERE_EXTRA_SECTIONS))
    },
    {
        id: 'msgn-term',
        title: 'MSGN Terminale',
        shortTitle: 'MSGN Terminale',
        level: 'Terminale STMG',
        color: 'emerald',
        flat: false,
        description: 'Organisé en thèmes et chapitres personnalisables. Révisions possibles par chapitre, par thème ou sur toute l’année.',
        themes: [
            {
                id: 'msgn-t1',
                number: 1,
                title: 'Thème 1',
                chapters: [
                    { id: 'msgn-t1-c1', number: 1, title: 'Chapitre 1', cards: [] }
                ]
            },
            {
                id: 'msgn-t2',
                number: 2,
                title: 'Thème 2',
                chapters: [
                    { id: 'msgn-t2-c1', number: 1, title: 'Chapitre 1', cards: [] }
                ]
            },
            {
                id: 'msgn-t3',
                number: 3,
                title: 'Thème 3',
                chapters: [
                    { id: 'msgn-t3-c1', number: 1, title: 'Chapitre 1', cards: [] }
                ]
            }
        ]
    }
];

class CartoClasseApp {
    constructor() {
        this.STORAGE_KEY = 'cartoclasse_curriculum_v1';
        this.MASTERY_KEY = 'cartoclasse_mastery_v1';

        this.teacherPin = '';
        this.teacherUnlocked = false;
        this.teacherAccessVisible = window.location.hash === '#prof';

        this.isLoadingRemote = true;
        this.isSavingRemote = false;
        this.hasUnsavedChanges = false;

        this.curriculum = this.normalizeCurriculum(this.loadLocalCurriculum());
        this.masteredIds = this.loadMastery();

        this.mode = 'student';
        this.view = 'home';

        this.selectedSubjectId = this.curriculum[0]?.id || 'mgt-1ere';
        this.expandedThemes = { 'msgn-t1': true, 'msgn-t2': false, 'msgn-t3': false };

        this.teacherSubjectId = this.curriculum[0]?.id || 'mgt-1ere';
        this.teacherFlatSectionId = 'annee-complete';
        this.teacherThemeId = null;
        this.teacherChapterId = null;
        this.syncTeacherSelection();

        this.studySession = null;
        this._pendingConfirmAction = null;

        this.checkIncomingSharedLink();
        this.bindHashChange();
        this.bindKeyboard();
        this.render();
        this.fetchFromGoogleDrive();
    }

    /* =========================================================
       NORMALISATION DES DONNÉES (COMPATIBILITÉ GOOGLE DRIVE)
       ========================================================= */
    normalizeCurriculum(data) {
        if (!Array.isArray(data) || data.length === 0) {
            return JSON.parse(JSON.stringify(EMPTY_CURRICULUM));
        }
        data.forEach(sub => {
            if (sub.flat) {
                if (!Array.isArray(sub.cards)) sub.cards = [];
                if (!Array.isArray(sub.extraSections)) {
                    sub.extraSections = JSON.parse(JSON.stringify(DEFAULT_1ERE_EXTRA_SECTIONS));
                } else {
                    DEFAULT_1ERE_EXTRA_SECTIONS.forEach(defSec => {
                        const existing = sub.extraSections.find(s => s.id === defSec.id);
                        if (!existing) {
                            sub.extraSections.push(JSON.parse(JSON.stringify(defSec)));
                        } else if (!Array.isArray(existing.cards)) {
                            existing.cards = [];
                        }
                    });
                }
            }
        });
        return data;
    }

    /* =========================================================
       SYNCHRONISATION GOOGLE DRIVE (APPS SCRIPT)
       ========================================================= */
    isScriptConfigured() {
        return GOOGLE_SCRIPT_URL && !GOOGLE_SCRIPT_URL.includes('COLLE_TON_ID_ICI');
    }

    async fetchFromGoogleDrive() {
        if (!this.isScriptConfigured()) {
            this.isLoadingRemote = false;
            this.render();
            return;
        }

        try {
            const response = await fetch(GOOGLE_SCRIPT_URL);
            const data = await response.json();
            if (Array.isArray(data) && data.length > 0) {
                this.curriculum = this.normalizeCurriculum(data);
                this.saveLocalCurriculum();
                this.syncTeacherSelection();
            }
        } catch (err) {
            console.warn('Impossible de charger depuis Google Drive :', err);
        } finally {
            this.isLoadingRemote = false;
            this.render();
        }
    }

    async saveToGoogleDrive() {
        if (!this.isScriptConfigured()) {
            this.showToast('Configurez GOOGLE_SCRIPT_URL dans app.js.');
            return;
        }
        if (!this.teacherUnlocked || !this.teacherPin) {
            this.requestTeacherMode();
            return;
        }

        this.isSavingRemote = true;
        this.render();

        try {
            const response = await fetch(GOOGLE_SCRIPT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    pin: this.teacherPin,
                    curriculum: this.curriculum
                })
            });

            const result = await response.json();
            if (result.ok) {
                this.hasUnsavedChanges = false;
                this.saveLocalCurriculum();
                this.showToast('Sauvegardé sur Google Drive !');
            } else {
                this.showToast(result.error || 'Erreur lors de la sauvegarde.');
            }
        } catch (err) {
            console.error(err);
            this.showToast('Échec de connexion à Google Drive.');
        } finally {
            this.isSavingRemote = false;
            this.render();
        }
    }

    /* =========================================================
       ACCÈS ENSEIGNANT & HASH URL (#prof)
       ========================================================= */
    bindHashChange() {
        window.addEventListener('hashchange', () => {
            if (window.location.hash === '#prof') {
                this.teacherAccessVisible = true;
                this.render();
            }
        });
    }

    requestTeacherMode() {
        if (this.teacherUnlocked) {
            this.setMode('teacher');
            return;
        }
        const input = document.getElementById('teacher-pin-input');
        const modal = document.getElementById('pin-modal');
        if (input) input.value = '';
        if (modal) {
            modal.classList.remove('hidden');
            modal.classList.add('flex');
            setTimeout(() => input && input.focus(), 40);
        }
    }

    closePinModal() {
        const modal = document.getElementById('pin-modal');
        if (modal) {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }
    }

    async verifyTeacherPin(event) {
        event.preventDefault();
        const input = document.getElementById('teacher-pin-input');
        const code = (input?.value || '').trim();
        if (!code) return;

        if (!this.isScriptConfigured()) {
            this.showToast('URL Google Apps Script manquante dans app.js.');
            return;
        }

        try {
            const response = await fetch(GOOGLE_SCRIPT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    action: 'verify',
                    pin: code
                })
            });
            const result = await response.json();
            if (!result.ok) {
                this.showToast('Code PIN refusé par Google Drive.');
                if (input) {
                    input.value = '';
                    input.focus();
                }
                return;
            }
        } catch (e) {
            this.showToast('Impossible de vérifier le code PIN en ligne.');
            return;
        }

        this.teacherPin = code;
        this.teacherUnlocked = true;
        this.teacherAccessVisible = true;
        this.closePinModal();
        this.setMode('teacher');
        this.showToast('Mode enseignant activé.');
    }

    /* =========================================================
       PERSISTANCE LOCALE & PARTAGE URL
       ========================================================= */
    loadLocalCurriculum() {
        try {
            const saved = localStorage.getItem(this.STORAGE_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            }
        } catch (e) {}
        return JSON.parse(JSON.stringify(EMPTY_CURRICULUM));
    }

    saveLocalCurriculum() {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.curriculum));
        } catch (e) {}
    }

    markDirty() {
        this.hasUnsavedChanges = true;
        this.saveLocalCurriculum();
        const saveBtn = document.getElementById('btn-save-drive');
        if (saveBtn) {
            saveBtn.classList.add('ring-2', 'ring-amber-400');
        }
    }

    loadMastery() {
        try {
            const saved = localStorage.getItem(this.MASTERY_KEY);
            if (saved) return new Set(JSON.parse(saved));
        } catch (e) {}
        return new Set();
    }

    saveMastery() {
        try {
            localStorage.setItem(this.MASTERY_KEY, JSON.stringify([...this.masteredIds]));
        } catch (e) {}
    }

    checkIncomingSharedLink() {
        try {
            const hash = window.location.hash;
            if (!hash || !hash.startsWith('#deck=')) return;
            const encoded = hash.slice(6);
            const jsonStr = decodeURIComponent(escape(atob(encoded)));
            const payload = JSON.parse(jsonStr);
            if (payload && Array.isArray(payload.cards) && payload.cards.length > 0) {
                const cards = payload.cards.map((c, idx) => ({
                    id: 'shared-' + idx,
                    front: c.f || c.front || '',
                    back: c.b || c.back || '',
                    _subjectTitle: payload.sub || 'Paquet partagé',
                    _themeTitle: '',
                    _chapterTitle: '',
                    _color: 'indigo'
                }));
                this.launchStudyCards(cards, payload.title || 'Paquet partagé', payload.sub || 'Révision élève');
            }
        } catch (e) {}
    }

    /* =========================================================
       ACCESSEURS DE DONNÉES
       ========================================================= */
    getSubject(id) {
        return this.curriculum.find(s => s.id === id) || this.curriculum[0];
    }

    getCardsForChapter(subject, theme, chapter) {
        return (chapter.cards || []).map(card => ({
            ...card,
            _subjectTitle: subject.shortTitle || subject.title,
            _themeTitle: theme.title,
            _chapterTitle: chapter.title,
            _color: subject.color
        }));
    }

    getCardsForTheme(subject, theme) {
        let list = [];
        (theme.chapters || []).forEach(ch => {
            list = list.concat(this.getCardsForChapter(subject, theme, ch));
        });
        return list;
    }

    getCardsForExtraSection(subject, section) {
        return (section?.cards || []).map(card => ({
            ...card,
            _subjectTitle: subject.shortTitle || subject.title,
            _themeTitle: section.title,
            _chapterTitle: '',
            _color: subject.color
        }));
    }

    getCardsForSubject(subject) {
        if (subject.flat) {
            return (subject.cards || []).map(card => ({
                ...card,
                _subjectTitle: subject.shortTitle || subject.title,
                _themeTitle: 'Année complète',
                _chapterTitle: '',
                _color: subject.color
            }));
        }
        let list = [];
        (subject.themes || []).forEach(th => {
            list = list.concat(this.getCardsForTheme(subject, th));
        });
        return list;
    }

    getTotalCardsCount(subject) {
        if (subject.flat) {
            const mainCount = (subject.cards || []).length;
            const extraCount = (subject.extraSections || []).reduce((acc, s) => acc + (s.cards || []).length, 0);
            return mainCount + extraCount;
        }
        return this.getCardsForSubject(subject).length;
    }

    computeMasteryStats(cards) {
        const total = cards.length;
        if (total === 0) return { count: 0, total: 0, percent: 0 };
        const count = cards.filter(c => this.masteredIds.has(c.id)).length;
        return { count, total, percent: Math.round((count / total) * 100) };
    }

    /* =========================================================
       NAVIGATION & CONTRÔLES
       ========================================================= */
    setMode(newMode) {
        if (newMode === 'teacher' && !this.teacherUnlocked) {
            this.requestTeacherMode();
            return;
        }
        this.mode = newMode;
        this.view = 'home';
        this.studySession = null;
        this.syncTeacherSelection();
        this.render();
    }

    goHome() {
        this.view = 'home';
        this.studySession = null;
        this.render();
    }

    selectStudentSubject(subjectId) {
        this.selectedSubjectId = subjectId;
        this.view = 'home';
        this.render();
    }

    toggleThemeAccordion(themeId) {
        this.expandedThemes[themeId] = !this.expandedThemes[themeId];
        this.render();
    }

    /* =========================================================
       SESSION DE RÉVISION INTERACTIVE
       ========================================================= */
    startStudyScope(scopeType, subjectId, themeId = null, chapterId = null, expressLimit = null) {
        const subject = this.getSubject(subjectId);
        if (!subject) return;

        let cards = [];
        let title = '';
        let subtitle = '';

        if (scopeType === 'extraSection') {
            const section = (subject.extraSections || []).find(s => s.id === themeId);
            if (!section) return;
            cards = this.getCardsForExtraSection(subject, section);
            title = `${subject.shortTitle} — ${section.title}`;
            subtitle = section.title;
        } else if (scopeType === 'subject' || subject.flat) {
            cards = this.getCardsForSubject(subject);
            title = `${subject.shortTitle} — Année complète`;
            subtitle = subject.flat ? 'Année complète' : `${subject.themes.length} thèmes`;
        } else if (scopeType === 'theme') {
            const theme = subject.themes.find(t => t.id === themeId);
            if (!theme) return;
            cards = this.getCardsForTheme(subject, theme);
            title = `${theme.title}`;
            subtitle = `${subject.shortTitle}`;
        } else if (scopeType === 'chapter') {
            const theme = subject.themes.find(t => t.id === themeId);
            const chapter = theme?.chapters.find(c => c.id === chapterId);
            if (!chapter) return;
            cards = this.getCardsForChapter(subject, theme, chapter);
            title = `${chapter.title}`;
            subtitle = `${subject.shortTitle} • ${theme.title}`;
        }

        if (cards.length === 0) {
            this.showToast('Aucune carte dans cette sélection pour le moment.');
            return;
        }

        if (expressLimit && cards.length > 1) {
            const limit = Math.min(expressLimit, cards.length);
            cards = this.shuffleArray([...cards]).slice(0, limit);
            title += ` (Express ${limit})`;
        }

        this.launchStudyCards(cards, title, subtitle);
    }

    launchStudyCards(cards, title, subtitle) {
        this.studySession = {
            title,
            subtitle,
            originalCards: [...cards],
            cards: [...cards],
            index: 0,
            isFlipped: false,
            reverseSide: false,
            reviewLater: [],
            knownCount: 0,
            completed: false
        };
        this.view = 'study';
        this.render();
    }

    flipCard() {
        if (!this.studySession || this.studySession.completed) return;
        this.studySession.isFlipped = !this.studySession.isFlipped;
        const cardInner = document.getElementById('flashcard-inner');
        if (cardInner) {
            cardInner.classList.toggle('is-flipped', this.studySession.isFlipped);
        } else {
            this.render();
        }
    }

    rateCard(known) {
        const s = this.studySession;
        if (!s || s.completed) return;
        const current = s.cards[s.index];

        if (known) {
            s.knownCount++;
            this.masteredIds.add(current.id);
        } else {
            s.reviewLater.push(current);
            this.masteredIds.delete(current.id);
        }
        this.saveMastery();

        if (s.index + 1 < s.cards.length) {
            s.index++;
            s.isFlipped = false;
        } else {
            s.completed = true;
        }
        this.render();
    }

    prevCard() {
        const s = this.studySession;
        if (!s || s.index <= 0) return;
        s.index--;
        s.isFlipped = false;
        this.render();
    }

    shuffleSession() {
        const s = this.studySession;
        if (!s) return;
        s.cards = this.shuffleArray([...s.cards]);
        s.index = 0;
        s.isFlipped = false;
        s.reviewLater = [];
        s.knownCount = 0;
        s.completed = false;
        this.render();
        this.showToast('Cartes mélangées.');
    }

    toggleReverseSide() {
        const s = this.studySession;
        if (!s) return;
        s.reverseSide = !s.reverseSide;
        s.isFlipped = false;
        this.render();
        this.showToast(s.reverseSide ? 'Mode inversé : Verso → Recto' : 'Mode normal : Recto → Verso');
    }

    retryMissedCards() {
        const s = this.studySession;
        if (!s || s.reviewLater.length === 0) return;
        const missed = [...s.reviewLater];
        s.cards = missed;
        s.index = 0;
        s.isFlipped = false;
        s.reviewLater = [];
        s.knownCount = 0;
        s.completed = false;
        this.render();
    }

    restartSession() {
        const s = this.studySession;
        if (!s) return;
        s.cards = [...s.originalCards];
        s.index = 0;
        s.isFlipped = false;
        s.reviewLater = [];
        s.knownCount = 0;
        s.completed = false;
        this.render();
    }

    /* =========================================================
       ESPACE ENSEIGNANT (SÉLECTION, DOMAINES, CHAPITRES, CARTES)
       ========================================================= */
    syncTeacherSelection() {
        const sub = this.getSubject(this.teacherSubjectId);
        if (!sub) return;
        this.teacherSubjectId = sub.id;
        if (sub.flat) {
            this.teacherThemeId = null;
            this.teacherChapterId = null;
            const validIds = ['annee-complete', ...(sub.extraSections || []).map(s => s.id)];
            if (!validIds.includes(this.teacherFlatSectionId)) {
                this.teacherFlatSectionId = 'annee-complete';
            }
            return;
        }
        const theme = sub.themes.find(t => t.id === this.teacherThemeId) || sub.themes[0];
        if (theme) {
            this.teacherThemeId = theme.id;
            const ch = theme.chapters.find(c => c.id === this.teacherChapterId) || theme.chapters[0];
            this.teacherChapterId = ch ? ch.id : null;
        }
    }

    selectTeacherSubject(id) {
        this.teacherSubjectId = id;
        this.syncTeacherSelection();
        this.render();
    }

    selectTeacherFlatSection(id) {
        this.teacherFlatSectionId = id;
        this.render();
    }

    selectTeacherTheme(id) {
        this.teacherThemeId = id;
        this.syncTeacherSelection();
        this.render();
    }

    selectTeacherChapter(id) {
        this.teacherChapterId = id;
        this.render();
    }

    getCurrentFlatDomainMeta(sub) {
        if (this.teacherFlatSectionId === 'annee-complete') {
            return { id: 'annee-complete', title: 'Année complète', isMain: true };
        }
        const sec = (sub.extraSections || []).find(s => s.id === this.teacherFlatSectionId);
        if (sec) {
            return { id: sec.id, title: sec.title, isMain: false };
        }
        return { id: 'annee-complete', title: 'Année complète', isMain: true };
    }

    getEditableCardContainer() {
        const sub = this.getSubject(this.teacherSubjectId);
        if (!sub) return null;
        if (sub.flat) {
            if (this.teacherFlatSectionId === 'annee-complete') {
                if (!Array.isArray(sub.cards)) sub.cards = [];
                return sub;
            }
            const sec = (sub.extraSections || []).find(s => s.id === this.teacherFlatSectionId);
            if (sec) {
                if (!Array.isArray(sec.cards)) sec.cards = [];
                return sec;
            }
            if (!Array.isArray(sub.cards)) sub.cards = [];
            return sub;
        }
        const theme = sub.themes?.find(t => t.id === this.teacherThemeId);
        return theme?.chapters?.find(c => c.id === this.teacherChapterId) || null;
    }

    addChapterToTheme() {
        const sub = this.getSubject(this.teacherSubjectId);
        if (!sub || sub.flat) return;
        const theme = sub.themes.find(t => t.id === this.teacherThemeId);
        if (!theme) return;

        const nextNum = theme.chapters.length + 1;
        const newCh = {
            id: 'ch-' + Date.now(),
            number: nextNum,
            title: `Chapitre ${nextNum}`,
            cards: []
        };
        theme.chapters.push(newCh);
        this.teacherChapterId = newCh.id;
        this.markDirty();
        this.render();
        this.showToast('Chapitre ajouté. Pensez à enregistrer sur Drive.');
    }

    requestDeleteCurrentChapter() {
        const sub = this.getSubject(this.teacherSubjectId);
        if (!sub || sub.flat) return;
        const theme = sub.themes.find(t => t.id === this.teacherThemeId);
        if (!theme) return;

        if (theme.chapters.length <= 1) {
            this.showToast('Un thème doit conserver au moins un chapitre.');
            return;
        }

        const chapter = theme.chapters.find(c => c.id === this.teacherChapterId) || theme.chapters[0];
        if (!chapter) return;

        const cardCount = Array.isArray(chapter.cards) ? chapter.cards.length : 0;
        const cardWord = cardCount <= 1 ? 'carte' : 'cartes';

        this.openConfirmModal(
            `Supprimer « ${chapter.title} » ?`,
            `Cette action supprimera le chapitre « ${chapter.title} » (${theme.title} — ${sub.shortTitle}) ainsi que ${cardCount} ${cardWord} associée(s).`,
            () => this.deleteChapter(theme.id, chapter.id)
        );
    }

    deleteChapter(themeId, chapterId) {
        const sub = this.getSubject(this.teacherSubjectId);
        if (!sub || sub.flat) return;
        const theme = sub.themes.find(t => t.id === themeId);
        if (!theme || theme.chapters.length <= 1) return;

        const targetIndex = theme.chapters.findIndex(c => c.id === chapterId);
        if (targetIndex === -1) return;

        theme.chapters.splice(targetIndex, 1);
        theme.chapters.forEach((ch, idx) => {
            ch.number = idx + 1;
        });

        const fallback = theme.chapters[Math.min(targetIndex, theme.chapters.length - 1)] || theme.chapters[0];
        this.teacherChapterId = fallback ? fallback.id : null;

        this.markDirty();
        this.render();
        this.showToast('Chapitre supprimé.');
    }

    openConfirmModal(title, message, onConfirm) {
        this._pendingConfirmAction = typeof onConfirm === 'function' ? onConfirm : null;
        document.getElementById('confirm-modal-title').textContent = title;
        document.getElementById('confirm-modal-message').textContent = message;
        const modal = document.getElementById('confirm-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    closeConfirmModal() {
        this._pendingConfirmAction = null;
        const modal = document.getElementById('confirm-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

    executeConfirmAction() {
        const action = this._pendingConfirmAction;
        this.closeConfirmModal();
        if (action) action();
    }

    updateThemeTitle(newTitle) {
        const sub = this.getSubject(this.teacherSubjectId);
        if (!sub || sub.flat) return;
        const theme = sub.themes.find(t => t.id === this.teacherThemeId);
        if (!theme) return;
        theme.title = newTitle;
        this.markDirty();
    }

    updateChapterTitle(newTitle) {
        const sub = this.getSubject(this.teacherSubjectId);
        if (!sub || sub.flat) return;
        const theme = sub.themes.find(t => t.id === this.teacherThemeId);
        const ch = theme?.chapters.find(c => c.id === this.teacherChapterId);
        if (!ch) return;
        ch.title = newTitle;
        this.markDirty();
    }

    addCardToCurrentChapter() {
        const container = this.getEditableCardContainer();
        if (!container) return;

        const newCard = {
            id: 'card-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
            front: '',
            back: ''
        };
        container.cards.push(newCard);
        this.markDirty();
        this.render();
        setTimeout(() => {
            const el = document.getElementById(`front-${newCard.id}`);
            if (el) el.focus();
        }, 40);
    }

    updateCard(cardId, field, value) {
        const container = this.getEditableCardContainer();
        const card = container?.cards.find(c => c.id === cardId);
        if (!card) return;
        card[field] = value;
        this.markDirty();
    }

    deleteCard(cardId) {
        const container = this.getEditableCardContainer();
        if (!container) return;
        container.cards = container.cards.filter(c => c.id !== cardId);
        this.markDirty();
        this.render();
        this.showToast('Carte supprimée.');
    }

    /* =========================================================
       IMPORT / EXPORT (TEXTE, CSV, JSON)
       ========================================================= */
    openImportModal() {
        const sub = this.getSubject(this.teacherSubjectId);
        if (!sub) return;

        if (sub.flat) {
            const domain = this.getCurrentFlatDomainMeta(sub);
            document.getElementById('import-target-label').textContent = `${sub.shortTitle} — ${domain.title}`;
        } else {
            const theme = sub.themes.find(t => t.id === this.teacherThemeId);
            const chapter = theme?.chapters.find(c => c.id === this.teacherChapterId);
            if (!chapter) return;
            document.getElementById('import-target-label').textContent = `${sub.shortTitle} • ${theme.title} • ${chapter.title}`;
        }

        document.getElementById('import-raw-text').value = '';
        document.getElementById('import-file-input').value = '';
        const modal = document.getElementById('import-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    closeImportModal() {
        const modal = document.getElementById('import-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

    handleFileImport(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            const content = String(e.target?.result || '');
            const container = this.getEditableCardContainer();
            if (!container) return;

            if (file.name.toLowerCase().endsWith('.json')) {
                try {
                    const parsed = JSON.parse(content);
                    const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.cards) ? parsed.cards : []);
                    let added = 0;
                    list.forEach((item, idx) => {
                        const front = String(item.front || item.question || item.f || '').trim();
                        const back = String(item.back || item.answer || item.b || '').trim();
                        if (front && back) {
                            container.cards.push({ id: 'json-' + Date.now() + '-' + idx, front, back });
                            added++;
                        }
                    });
                    if (added > 0) {
                        this.markDirty();
                        this.closeImportModal();
                        this.render();
                        this.showToast(`${added} carte(s) importée(s) depuis JSON.`);
                    } else {
                        this.showToast('Aucune carte valide trouvée dans le JSON.');
                    }
                } catch (err) {
                    this.showToast('Fichier JSON invalide.');
                }
                return;
            }

            document.getElementById('import-raw-text').value = content;
        };
        reader.readAsText(file, 'UTF-8');
    }

    handleTextImport() {
        const rawText = document.getElementById('import-raw-text').value.trim();
        if (!rawText) {
            this.showToast('Veuillez saisir ou importer du contenu.');
            return;
        }

        const container = this.getEditableCardContainer();
        if (!container) return;

        const lines = rawText.split(/\r?\n/).filter(l => l.trim().length > 0);
        let added = 0;
        lines.forEach((line, idx) => {
            const sep = line.includes('\t') ? '\t' : ';';
            const parts = line.split(sep);
            if (parts.length >= 2) {
                const front = parts[0].replace(/^"|"$/g, '').trim();
                const back = parts.slice(1).join(sep).replace(/^"|"$/g, '').trim();
                if (front && back) {
                    container.cards.push({ id: 'imp-' + Date.now() + '-' + idx, front, back });
                    added++;
                }
            }
        });

        if (added > 0) {
            this.markDirty();
            this.closeImportModal();
            this.render();
            this.showToast(`${added} carte(s) ajoutée(s).`);
        } else {
            this.showToast('Format attendu : Question ; Réponse');
        }
    }

    exportCurrentCardsCsv() {
        const sub = this.getSubject(this.teacherSubjectId);
        const container = this.getEditableCardContainer();
        if (!sub || !container) return;

        const suffix = sub.flat ? this.getCurrentFlatDomainMeta(sub).id : container.id;
        const rows = container.cards.map(c => `"${(c.front || '').replace(/"/g, '""')}";"${(c.back || '').replace(/"/g, '""')}"`);
        const csvContent = '\uFEFF' + rows.join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${sub.id}-${suffix}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        this.showToast('Export CSV téléchargé.');
    }

    exportCurrentCardsJson() {
        const sub = this.getSubject(this.teacherSubjectId);
        const container = this.getEditableCardContainer();
        if (!sub || !container) return;

        const domainMeta = sub.flat ? this.getCurrentFlatDomainMeta(sub) : null;
        const suffix = sub.flat ? domainMeta.id : container.id;
        const data = JSON.stringify({
            subject: sub.title,
            scope: sub.flat ? domainMeta.title : container.title,
            cards: (container.cards || []).map(c => ({ front: c.front, back: c.back }))
        }, null, 2);

        const blob = new Blob([data], { type: 'application/json;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${sub.id}-${suffix}.json`;
        a.click();
        URL.revokeObjectURL(url);
        this.showToast('Export JSON téléchargé.');
    }

    /* =========================================================
       PARTAGE LIEN & QR CODE
       ========================================================= */
    openShareModal(scopeType, subjectId, themeId = null, chapterId = null) {
        const subject = this.getSubject(subjectId);
        if (!subject) return;

        let cards = [];
        let title = '';

        if (scopeType === 'extraSection') {
            const section = (subject.extraSections || []).find(s => s.id === themeId);
            if (!section) return;
            cards = this.getCardsForExtraSection(subject, section);
            title = `${subject.shortTitle} — ${section.title}`;
        } else if (scopeType === 'subject' || subject.flat) {
            cards = this.getCardsForSubject(subject);
            title = `${subject.shortTitle} — Année complète`;
        } else if (scopeType === 'theme') {
            const theme = subject.themes.find(t => t.id === themeId);
            if (!theme) return;
            cards = this.getCardsForTheme(subject, theme);
            title = `${subject.shortTitle} — ${theme.title}`;
        } else if (scopeType === 'chapter') {
            const theme = subject.themes.find(t => t.id === themeId);
            const chapter = theme?.chapters.find(c => c.id === chapterId);
            if (!chapter) return;
            cards = this.getCardsForChapter(subject, theme, chapter);
            title = `${subject.shortTitle} — ${chapter.title}`;
        }

        const payload = {
            title,
            sub: subject.shortTitle,
            cards: cards.map(c => ({ f: c.front, b: c.back }))
        };

        const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
        const baseUrl = window.location.href.split('#')[0];
        const shareUrl = `${baseUrl}#deck=${encoded}`;

        document.getElementById('share-modal-title').textContent = title;
        document.getElementById('share-url-input').value = shareUrl;

        const qrContainer = document.getElementById('share-qrcode');
        qrContainer.innerHTML = '';
        if (typeof QRCode !== 'undefined') {
            new QRCode(qrContainer, {
                text: shareUrl,
                width: 168,
                height: 168,
                colorDark: '#0f172a',
                colorLight: '#ffffff',
                correctLevel: QRCode.CorrectLevel.L
            });
        }

        const modal = document.getElementById('share-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    closeShareModal() {
        const modal = document.getElementById('share-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

    copyShareLink() {
        const input = document.getElementById('share-url-input');
        input.select();
        input.setSelectionRange(0, 99999);
        document.execCommand('copy');
        this.showToast('Lien copié.');
    }

    /* =========================================================
       UTILITAIRES & CLAVIER
       ========================================================= */
    bindKeyboard() {
        document.addEventListener('keydown', (e) => {
            if (this.view !== 'study' || !this.studySession || this.studySession.completed) return;
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;

            if (e.code === 'Space') {
                e.preventDefault();
                this.flipCard();
            } else if (e.code === 'ArrowRight') {
                this.rateCard(true);
            } else if (e.code === 'ArrowLeft') {
                this.prevCard();
            }
        });
    }

    shuffleArray(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    formatMultiline(str) {
        return this.escapeHtml(str).replace(/\n/g, '<br>');
    }

    showToast(msg) {
        const box = document.getElementById('toast-box');
        const label = document.getElementById('toast-message');
        if (!box || !label) return;
        label.textContent = msg;
        box.classList.remove('opacity-0');
        clearTimeout(this._toastTimer);
        this._toastTimer = setTimeout(() => {
            box.classList.add('opacity-0');
        }, 2600);
    }

    /* =========================================================
       RENDU DES VUES
       ========================================================= */
    render() {
        const switcher = document.getElementById('mode-switcher');
        if (switcher) {
            if (this.teacherAccessVisible || this.teacherUnlocked) {
                switcher.classList.remove('hidden');
                switcher.classList.add('flex');
            } else {
                switcher.classList.add('hidden');
                switcher.classList.remove('flex');
            }
        }

        const btnStudent = document.getElementById('btn-mode-student');
        const btnTeacher = document.getElementById('btn-mode-teacher');
        if (btnStudent && btnTeacher) {
            if (this.mode === 'student') {
                btnStudent.className = 'px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 bg-white text-indigo-700 shadow-sm';
                btnTeacher.className = 'px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 text-slate-600 hover:text-slate-900';
            } else {
                btnTeacher.className = 'px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 bg-white text-indigo-700 shadow-sm';
                btnStudent.className = 'px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 text-slate-600 hover:text-slate-900';
            }
        }

        const root = document.getElementById('app-root');
        if (this.view === 'study' && this.studySession) {
            root.innerHTML = this.renderStudyView();
        } else if (this.mode === 'teacher' && this.teacherUnlocked) {
            root.innerHTML = this.renderTeacherView();
        } else {
            this.mode = 'student';
            root.innerHTML = this.renderStudentHome();
        }
    }

    /* --- VUE ACCUEIL ÉLÈVE --- */
    renderStudentHome() {
        const activeSubject = this.getSubject(this.selectedSubjectId);
        const themeStyle = SUBJECT_THEMES[activeSubject.color] || SUBJECT_THEMES.indigo;
        const subjectCards = this.getCardsForSubject(activeSubject);
        const subjectStats = this.computeMasteryStats(subjectCards);
        const expressCount = Math.min(15, subjectCards.length);
        let continuousChapterNumber = 0;

        return `
            <div class="animate-fade-in space-y-6">
                ${this.isLoadingRemote ? `
                    <div class="bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center gap-2">
                        <span>Chargement des dernières cartes depuis Google Drive...</span>
                    </div>
                ` : ''}

                <!-- Sélecteur de matière -->
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    ${this.curriculum.map(sub => {
                        const isSelected = sub.id === activeSubject.id;
                        const st = SUBJECT_THEMES[sub.color] || SUBJECT_THEMES.indigo;
                        const count = this.getTotalCardsCount(sub);
                        return `
                            <button type="button" onclick="app.selectStudentSubject('${sub.id}')"
                                class="p-4 rounded-2xl border-2 text-left transition-all flex items-center justify-between gap-3 ${isSelected ? `bg-white ${st.border} shadow-md` : 'bg-white/70 border-slate-200/80 hover:bg-white'}">
                                <div>
                                    <span class="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${st.badge} mb-1">${this.escapeHtml(sub.level)}</span>
                                    <h2 class="font-display font-extrabold text-base sm:text-lg text-slate-900">${this.escapeHtml(sub.title)}</h2>
                                    <p class="text-xs text-slate-500 mt-0.5">
                                        ${sub.flat ? `3 domaines • ${count} carte(s)` : `${sub.themes.length} thèmes • ${count} carte(s)`}
                                    </p>
                                </div>
                                <div class="w-9 h-9 rounded-xl ${isSelected ? st.softBg : 'bg-slate-100'} flex items-center justify-center shrink-0">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" class="w-4 h-4 ${isSelected ? st.text : 'text-slate-400'}">
                                        <path d="m9 18 6-6-6-6"/>
                                    </svg>
                                </div>
                            </button>
                        `;
                    }).join('')}
                </div>

                <!-- Bannière Année Complète -->
                <div class="bg-gradient-to-r ${themeStyle.gradient} rounded-3xl p-6 sm:p-7 text-white shadow-lg">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                        <div class="space-y-2 max-w-xl">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="inline-flex items-center px-3 py-1 rounded-full bg-white/20 text-xs font-bold">
                                    ${this.escapeHtml(activeSubject.title)}
                                </span>
                                <span class="inline-flex items-center px-3 py-1 rounded-full bg-black/20 text-xs font-semibold">
                                    Maîtrise : ${subjectStats.count}/${subjectStats.total} (${subjectStats.percent}%)
                                </span>
                            </div>
                            <h1 class="font-display font-extrabold text-2xl sm:text-3xl tracking-tight">Année complète</h1>
                            <p class="text-white/90 text-xs sm:text-sm leading-relaxed">
                                ${this.escapeHtml(activeSubject.description || '')}
                            </p>
                        </div>

                        <div class="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0">
                            <button type="button" onclick="app.startStudyScope('subject', '${activeSubject.id}')"
                                class="px-5 py-3.5 bg-white text-slate-900 hover:bg-slate-50 rounded-2xl font-display font-extrabold text-sm shadow-md transition-transform active:scale-95 flex items-center justify-center gap-2">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" class="w-4 h-4 ${themeStyle.text}">
                                    <polygon points="5 3 19 12 5 21 5 3"></polygon>
                                </svg>
                                <span>Réviser l'année (${subjectCards.length})</span>
                            </button>
                            ${subjectCards.length > 1 ? `
                                <button type="button" onclick="app.startStudyScope('subject', '${activeSubject.id}', null, null, 15)"
                                    class="px-4 py-2.5 bg-white/15 hover:bg-white/25 text-white border border-white/25 rounded-xl font-bold text-xs transition-colors flex items-center justify-center gap-1.5">
                                    <span>Mode Express (${expressCount} cartes aléatoires)</span>
                                </button>
                            ` : ''}
                        </div>
                    </div>
                </div>

                <!-- Encarts thématiques spécifiques à Management 1ère (sous Année complète) -->
                ${activeSubject.flat && Array.isArray(activeSubject.extraSections) ? `
                    <div class="space-y-3">
                        ${activeSubject.extraSections.map(sec => {
                            const secCards = this.getCardsForExtraSection(activeSubject, sec);
                            const secStats = this.computeMasteryStats(secCards);
                            return `
                                <div class="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex items-center justify-between gap-4 hover:border-indigo-200 transition-colors">
                                    <div class="min-w-0 flex-1 space-y-1">
                                        <div class="flex flex-wrap items-center gap-2">
                                            <span class="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${themeStyle.badge}">
                                                ${this.escapeHtml(activeSubject.shortTitle)}
                                            </span>
                                            <span class="text-xs font-semibold text-slate-500">
                                                ${secCards.length} carte(s) • Maîtrise : ${secStats.count}/${secStats.total} (${secStats.percent}%)
                                            </span>
                                        </div>
                                        <h3 class="font-display font-extrabold text-base sm:text-lg text-slate-900">
                                            ${this.escapeHtml(sec.title)}
                                        </h3>
                                        ${sec.description ? `<p class="text-xs text-slate-500">${this.escapeHtml(sec.description)}</p>` : ''}
                                    </div>

                                    <button type="button" onclick="app.startStudyScope('extraSection', '${activeSubject.id}', '${sec.id}')"
                                        class="px-4 py-2.5 ${themeStyle.btn} rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-transform active:scale-95 shrink-0 flex items-center gap-1.5">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" class="w-4 h-4">
                                            <polygon points="5 3 19 12 5 21 5 3"></polygon>
                                        </svg>
                                        <span>Réviser (${secCards.length})</span>
                                    </button>
                                </div>
                            `;
                        }).join('')}
                    </div>
                ` : ''}

                <!-- Section Thèmes & Chapitres (uniquement pour MSGN Terminale) -->
                ${activeSubject.flat ? '' : `
                    <div class="space-y-4">
                        <div class="flex items-center justify-between">
                            <h3 class="font-display font-bold text-base sm:text-lg text-slate-900">Révision par Thème ou par Chapitre</h3>
                            <span class="text-xs font-medium text-slate-500">${activeSubject.themes.length} thèmes</span>
                        </div>

                        ${activeSubject.themes.map(theme => {
                            const themeCards = this.getCardsForTheme(activeSubject, theme);
                            const themeStats = this.computeMasteryStats(themeCards);
                            const isOpen = Boolean(this.expandedThemes[theme.id]);
                            const themeChaptersWithNumber = theme.chapters.map(ch => {
                                continuousChapterNumber += 1;
                                return { chapter: ch, displayNum: continuousChapterNumber };
                            });

                            return `
                                <div class="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                                    <div class="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
                                        <button type="button" onclick="app.toggleThemeAccordion('${theme.id}')" class="flex items-start gap-3 text-left flex-1">
                                            <span class="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-display font-extrabold text-xs shrink-0 mt-0.5">
                                                Thème ${theme.number}
                                            </span>
                                            <div>
                                                <h4 class="font-display font-bold text-sm sm:text-base text-slate-900 leading-snug">${this.escapeHtml(theme.title)}</h4>
                                                <p class="text-xs text-slate-500 mt-1">${theme.chapters.length} chapitre(s) • ${themeCards.length} carte(s) • ${themeStats.percent}% acquises</p>
                                            </div>
                                        </button>

                                        <div class="flex items-center gap-2 self-end sm:self-center shrink-0">
                                            <button type="button" onclick="app.startStudyScope('theme', '${activeSubject.id}', '${theme.id}')"
                                                class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors">
                                                Réviser le thème (${themeCards.length})
                                            </button>
                                            <button type="button" onclick="app.toggleThemeAccordion('${theme.id}')"
                                                class="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                                aria-label="Afficher ou masquer les chapitres">
                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" class="w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}">
                                                    <path d="m6 9 6 6 6-6"/>
                                                </svg>
                                            </button>
                                        </div>
                                    </div>

                                    ${isOpen ? `
                                        <div class="divide-y divide-slate-100 border-t border-slate-200/80">
                                            ${themeChaptersWithNumber.map(({ chapter: ch, displayNum }) => {
                                                const chCards = this.getCardsForChapter(activeSubject, theme, ch);
                                                const chStats = this.computeMasteryStats(chCards);
                                                return `
                                                    <div class="p-3.5 sm:px-5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors">
                                                        <div class="min-w-0 flex-1">
                                                            <span class="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Chapitre ${displayNum}</span>
                                                            <p class="text-xs sm:text-sm font-semibold text-slate-800 truncate">${this.escapeHtml(ch.title)}</p>
                                                            <span class="text-[11px] text-slate-400">${chCards.length} carte(s) • ${chStats.count}/${chStats.total} acquises</span>
                                                        </div>
                                                        <button type="button" onclick="app.startStudyScope('chapter', '${activeSubject.id}', '${theme.id}', '${ch.id}')"
                                                            class="px-3.5 py-2 bg-slate-100 hover:bg-emerald-600 hover:text-white text-slate-800 rounded-xl text-xs font-bold transition-colors shrink-0">
                                                            Réviser
                                                        </button>
                                                    </div>
                                                `;
                                            }).join('')}
                                        </div>
                                    ` : ''}
                                </div>
                            `;
                        }).join('')}
                    </div>
                `}
            </div>
        `;
    }

    /* --- VUE RÉVISION INTERACTIVE (CARTE 3D) --- */
    renderStudyView() {
        const s = this.studySession;
        const total = s.cards.length;

        if (s.completed) {
            const scorePct = Math.round((s.knownCount / total) * 100);
            return `
                <div class="max-w-xl mx-auto bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-lg text-center space-y-6 animate-fade-in">
                    <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" class="w-7 h-7">
                            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                            <polyline points="22 4 12 14.01 9 11.01"/>
                        </svg>
                    </div>
                    <div class="space-y-1.5">
                        <span class="text-xs font-bold uppercase tracking-wider text-indigo-600">Session terminée</span>
                        <h2 class="font-display font-extrabold text-xl sm:text-2xl text-slate-900">${this.escapeHtml(s.title)}</h2>
                        <p class="text-sm text-slate-600">Acquis : <strong>${s.knownCount}</strong> / <strong>${total}</strong> (${scorePct}%).</p>
                    </div>

                    <div class="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
                        ${s.reviewLater.length > 0 ? `
                            <button type="button" onclick="app.retryMissedCards()" class="px-5 py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-2xl text-xs sm:text-sm font-bold shadow-sm">
                                Revoir « À revoir » (${s.reviewLater.length})
                            </button>
                        ` : ''}
                        <button type="button" onclick="app.restartSession()" class="px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs sm:text-sm font-bold shadow-sm">
                            Recommencer
                        </button>
                        <button type="button" onclick="app.goHome()" class="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs sm:text-sm font-bold">
                            Retour au menu
                        </button>
                    </div>
                </div>
            `;
        }

        const currentCard = s.cards[s.index];
        const theme = SUBJECT_THEMES[currentCard._color] || SUBJECT_THEMES.indigo;
        const progressPct = Math.round(((s.index + 1) / total) * 100);

        const frontLabel = s.reverseSide ? 'Verso' : 'Recto';
        const backLabel = s.reverseSide ? 'Recto' : 'Verso';
        const frontText = s.reverseSide ? currentCard.back : currentCard.front;
        const backText = s.reverseSide ? currentCard.front : currentCard.back;

        const contextParts = [currentCard._subjectTitle, currentCard._themeTitle, currentCard._chapterTitle].filter(Boolean);
        const contextTag = contextParts.join(' • ');

        return `
            <div class="max-w-2xl mx-auto space-y-5 animate-fade-in">
                <div class="flex items-center justify-between gap-3">
                    <button type="button" onclick="app.goHome()" class="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 shadow-2xs">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" class="w-4 h-4"><path d="m15 18-6-6 6-6"/></svg>
                        <span>Retour</span>
                    </button>

                    <div class="text-center min-w-0 flex-1">
                        <h2 class="font-display font-bold text-xs sm:text-sm text-slate-900 truncate">${this.escapeHtml(s.title)}</h2>
                        <p class="text-[11px] text-slate-500">Carte ${s.index + 1} sur ${total}</p>
                    </div>

                    <div class="flex items-center gap-1.5">
                        <button type="button" onclick="app.shuffleSession()" title="Mélanger les cartes" class="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" class="w-4 h-4">
                                <polyline points="16 3 21 3 21 8"></polyline>
                                <line x1="4" y1="20" x2="21" y2="3"></line>
                                <polyline points="21 16 21 21 16 21"></polyline>
                                <line x1="15" y1="15" x2="21" y2="21"></line>
                                <line x1="4" y1="4" x2="9" y2="9"></line>
                            </svg>
                        </button>
                        <button type="button" onclick="app.toggleReverseSide()" title="Inverser Recto / Verso" class="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" class="w-4 h-4">
                                <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
                                <path d="M3 3v5h5"/>
                                <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/>
                                <path d="M16 16h5v5"/>
                            </svg>
                        </button>
                    </div>
                </div>

                <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div class="h-full bg-indigo-600 transition-all duration-300" style="width: ${progressPct}%"></div>
                </div>

                <div onclick="app.flipCard()" class="perspective-1000 cursor-pointer select-none">
                    <div id="flashcard-inner" class="relative w-full h-80 sm:h-96 transform-style-3d ${s.isFlipped ? 'is-flipped' : ''}">
                        <div class="absolute inset-0 backface-hidden bg-white rounded-3xl border-2 border-slate-200/90 shadow-lg p-5 sm:p-8 flex flex-col justify-between">
                            <div class="flex items-center justify-between gap-2">
                                <span class="px-3 py-1 rounded-full text-xs font-bold ${theme.badge}">${frontLabel}</span>
                                <span class="text-[11px] font-semibold text-slate-400 truncate max-w-[65%]">${this.escapeHtml(contextTag)}</span>
                            </div>

                            <div class="my-auto text-center px-2 overflow-y-auto max-h-56">
                                <p class="font-display font-bold text-lg sm:text-xl text-slate-900 leading-snug">
                                    ${this.formatMultiline(frontText)}
                                </p>
                            </div>

                            <div class="text-center text-xs font-semibold text-slate-400">
                                Cliquer, toucher ou appuyer sur Espace pour retourner
                            </div>
                        </div>

                        <div class="absolute inset-0 backface-hidden rotate-y-180 bg-slate-900 text-white rounded-3xl border-2 border-slate-800 shadow-xl p-5 sm:p-8 flex flex-col justify-between">
                            <div class="flex items-center justify-between gap-2">
                                <span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300">${backLabel}</span>
                                <span class="text-[11px] font-medium text-slate-400 truncate max-w-[65%]">${this.escapeHtml(contextTag)}</span>
                            </div>

                            <div class="my-auto text-center px-2 overflow-y-auto max-h-56">
                                <p class="text-sm sm:text-base font-medium text-slate-100 leading-relaxed">
                                    ${this.formatMultiline(backText)}
                                </p>
                            </div>

                            <div class="text-center text-xs font-medium text-slate-400">
                                Choisissez « À revoir » ou « Acquis »
                            </div>
                        </div>
                    </div>
                </div>

                <div class="grid grid-cols-3 gap-2.5 sm:gap-3 pt-1">
                    <button type="button" onclick="app.prevCard()" ${s.index === 0 ? 'disabled' : ''}
                        class="py-3.5 px-3 rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold text-xs sm:text-sm disabled:opacity-40 hover:bg-slate-50 transition-colors">
                        Précédente
                    </button>

                    <button type="button" onclick="app.rateCard(false)"
                        class="py-3.5 px-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 font-bold text-xs sm:text-sm transition-colors">
                        À revoir
                    </button>

                    <button type="button" onclick="app.rateCard(true)"
                        class="py-3.5 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-sm transition-colors">
                        Acquis
                    </button>
                </div>
            </div>
        `;
    }

    /* --- VUE ENSEIGNANT --- */
    renderTeacherView() {
        const sub = this.getSubject(this.teacherSubjectId);
        const st = SUBJECT_THEMES[sub.color] || SUBJECT_THEMES.indigo;
        const isFlat = Boolean(sub.flat);
        const flatDomain = isFlat ? this.getCurrentFlatDomainMeta(sub) : null;
        const theme = isFlat ? null : (sub.themes.find(t => t.id === this.teacherThemeId) || sub.themes[0]);
        const chapter = isFlat ? null : (theme.chapters.find(c => c.id === this.teacherChapterId) || theme.chapters[0]);
        const container = this.getEditableCardContainer();
        const cardsList = container?.cards || [];

        return `
            <div class="animate-fade-in space-y-6">
                <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                        <span class="inline-block px-2.5 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-xs font-bold mb-1">Espace Enseignant</span>
                        <h1 class="font-display font-extrabold text-xl sm:text-2xl text-slate-900">Édition des cartes &amp; Synchronisation Drive</h1>
                        <p class="text-xs sm:text-sm text-slate-500 mt-1">
                            Modifiez vos domaines, chapitres et cartes, puis cliquez sur <strong>Enregistrer sur Drive</strong> pour publier aux élèves.
                        </p>
                    </div>

                    <div class="flex flex-wrap items-center gap-2">
                        <button type="button" id="btn-save-drive" onclick="app.saveToGoogleDrive()" ${this.isSavingRemote ? 'disabled' : ''}
                            class="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm ${this.hasUnsavedChanges ? 'ring-2 ring-amber-400' : ''}">
                            ${this.isSavingRemote ? 'Enregistrement...' : (this.hasUnsavedChanges ? 'Enregistrer sur Drive *' : 'Enregistrer sur Drive')}
                        </button>

                        ${isFlat ? `
                            <button type="button" onclick="app.openShareModal('${flatDomain.isMain ? 'subject' : 'extraSection'}', '${sub.id}', '${flatDomain.id}')"
                                class="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs">
                                QR / Lien
                            </button>
                        ` : `
                            <button type="button" onclick="app.openShareModal('chapter', '${sub.id}', '${theme.id}', '${chapter.id}')"
                                class="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs">
                                QR Chapitre
                            </button>
                        `}
                    </div>
                </div>

                <!-- Sélecteurs en cascade -->
                <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs grid grid-cols-1 ${isFlat ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-4">
                    <div>
                        <label class="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Matière</label>
                        <select onchange="app.selectTeacherSubject(this.value)" class="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800">
                            ${this.curriculum.map(s => `<option value="${s.id}" ${s.id === sub.id ? 'selected' : ''}>${this.escapeHtml(s.title)}</option>`).join('')}
                        </select>
                    </div>

                    ${isFlat ? `
                        <div>
                            <label class="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Domaine</label>
                            <select onchange="app.selectTeacherFlatSection(this.value)" class="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800">
                                <option value="annee-complete" ${this.teacherFlatSectionId === 'annee-complete' ? 'selected' : ''}>Année complète (${(sub.cards || []).length})</option>
                                ${(sub.extraSections || []).map(sec => `
                                    <option value="${sec.id}" ${this.teacherFlatSectionId === sec.id ? 'selected' : ''}>${this.escapeHtml(sec.title)} (${(sec.cards || []).length})</option>
                                `).join('')}
                            </select>
                        </div>
                    ` : `
                        <div>
                            <label class="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Thème</label>
                            <select onchange="app.selectTeacherTheme(this.value)" class="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800">
                                ${sub.themes.map(t => `<option value="${t.id}" ${t.id === theme.id ? 'selected' : ''}>${this.escapeHtml(t.title)}</option>`).join('')}
                            </select>
                        </div>

                        <div>
                            <div class="flex items-center justify-between gap-2 mb-1.5">
                                <label class="block text-xs font-bold text-slate-500 uppercase tracking-wider">Chapitre</label>
                                <div class="flex items-center gap-2.5">
                                    <button type="button" onclick="app.addChapterToTheme()" class="text-xs font-bold text-indigo-600 hover:underline">+ Ajouter chapitre</button>
                                    ${theme.chapters.length > 1 ? `
                                        <button type="button" onclick="app.requestDeleteCurrentChapter()" class="text-xs font-bold text-rose-600 hover:underline">Supprimer</button>
                                    ` : ''}
                                </div>
                            </div>
                            <select onchange="app.selectTeacherChapter(this.value)" class="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800">
                                ${theme.chapters.map(c => `<option value="${c.id}" ${c.id === chapter.id ? 'selected' : ''}>${this.escapeHtml(c.title)}</option>`).join('')}
                            </select>
                        </div>
                    `}
                </div>

                <!-- Éditeur de cartes -->
                <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                        <div class="flex-1 space-y-3">
                            ${isFlat ? `
                                <span class="block text-[11px] font-bold uppercase tracking-wider ${st.text} mb-1">${this.escapeHtml(flatDomain.title)}</span>
                                <h2 class="font-display font-bold text-base sm:text-lg text-slate-900">${this.escapeHtml(sub.title)} — ${this.escapeHtml(flatDomain.title)} (${cardsList.length} carte(s))</h2>
                            ` : `
                                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase tracking-wider ${st.text} mb-1">Nom du thème</label>
                                        <input type="text" value="${this.escapeHtml(theme.title)}"
                                            oninput="app.updateThemeTitle(this.value)"
                                            class="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm font-bold text-slate-900">
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase tracking-wider ${st.text} mb-1">Nom du chapitre</label>
                                        <div class="flex gap-2">
                                            <input type="text" value="${this.escapeHtml(chapter.title)}"
                                                oninput="app.updateChapterTitle(this.value)"
                                                class="flex-1 px-3.5 py-2 border border-slate-200 rounded-xl text-sm font-bold text-slate-900">
                                            ${theme.chapters.length > 1 ? `
                                                <button type="button" onclick="app.requestDeleteCurrentChapter()"
                                                    class="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold shrink-0">
                                                    Supprimer
                                                </button>
                                            ` : ''}
                                        </div>
                                    </div>
                                </div>
                            `}
                        </div>

                        <div class="flex flex-wrap items-center gap-2 shrink-0 self-end">
                            <button type="button" onclick="app.openImportModal()" class="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold">
                                Import
                            </button>
                            <button type="button" onclick="app.exportCurrentCardsCsv()" class="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold">
                                Export CSV
                            </button>
                            <button type="button" onclick="app.exportCurrentCardsJson()" class="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold">
                                Export JSON
                            </button>
                        </div>
                    </div>

                    <div class="space-y-3">
                        ${cardsList.map((card, idx) => `
                            <div class="bg-slate-50 rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row gap-3 items-start">
                                <span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-500 shrink-0">#${idx + 1}</span>
                                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1 w-full">
                                    <div>
                                        <label class="block text-[11px] font-bold text-slate-400 uppercase mb-1">Question</label>
                                        <textarea id="front-${card.id}" rows="2" oninput="app.updateCard('${card.id}', 'front', this.value)"
                                            class="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800">${this.escapeHtml(card.front)}</textarea>
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold text-slate-400 uppercase mb-1">Réponse</label>
                                        <textarea rows="2" oninput="app.updateCard('${card.id}', 'back', this.value)"
                                            class="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800">${this.escapeHtml(card.back)}</textarea>
                                    </div>
                                </div>
                                <button type="button" onclick="app.deleteCard('${card.id}')" title="Supprimer cette carte"
                                    class="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 self-end sm:self-center">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" class="w-4 h-4">
                                        <polyline points="3 6 5 6 21 6"></polyline>
                                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                    </svg>
                                </button>
                            </div>
                        `).join('')}

                        <button type="button" onclick="app.addCardToCurrentChapter()"
                            class="w-full py-3.5 border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-indigo-50/40 hover:bg-indigo-50 text-indigo-700 rounded-2xl font-bold text-sm transition-colors">
                            + Ajouter une carte
                        </button>
                    </div>
                </div>
            </div>
        `;
    }
}

let app;
window.addEventListener('DOMContentLoaded', () => {
    app = new CartoClasseApp();
});
