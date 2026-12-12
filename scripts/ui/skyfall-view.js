/** 총공세 DOM과 짧은 공격 효과의 수명만 소유한다. */
function createSkyfallView({
    document,
    openScreen,
    closeScreen,
    syncLayout,
    timers,
    sound,
    presentation,
}) {
    const { setTimeout: schedule, clearTimeout: cancel } = timers;
    const byId = (id) => document.getElementById(id);
    const words = new Map();
    const effects = new Set();
    const pending = new Set();
    let noticeTimer = null;
    const setText = (id, value) => {
        const element = byId(id);
        if (element && element.textContent !== String(value)) element.textContent = String(value);
    };
    function effect(className, word, duration) {
        const element = document.createElement('span');
        element.className = className;
        element.style.setProperty('--dest-left', word.style.left);
        element.style.setProperty('--dest-top', word.style.top);
        if (className === 'skyfall-hit') {
            element.style.left = word.style.left;
            element.style.top = word.style.top;
            element.textContent = '✦';
        }
        byId('skyfall-field').append(element);
        effects.add(element);
        const id = schedule(() => {
            pending.delete(id);
            effects.delete(element);
            element.remove();
        }, duration);
        pending.add(id);
    }
    const view = {
        notice(message) {
            if (noticeTimer !== null) cancel(noticeTimer);
            setText('skyfall-notice', message);
            noticeTimer = schedule(() => {
                setText('skyfall-notice', '');
                noticeTimer = null;
            }, 3500);
        },
        hud({ remaining, score, target, lives, maxLives, earned, itemAvailable, modifier }) {
            setText('skyfall-time', remaining);
            setText('skyfall-score', score + ' / ' + target);
            setText('skyfall-lives', '♥'.repeat(lives) + '♡'.repeat(maxLives - lives));
            setText('skyfall-gold', earned);
            const item = byId('skyfall-pause-btn');
            if (item) {
                if (item.disabled !== !itemAvailable) item.disabled = !itemAvailable;
                const title =
                    modifier === 'rush'
                        ? '도박: 적 등장 속도 증가'
                        : modifier === 'swift'
                          ? '도박: 일부 적이 빠르게 하강'
                          : '도박: 기본 속도';
                if (item.title !== title) item.title = title;
            }
        },
        clearChoice() {
            setText('skyfall-prompt', '내려오는 단어를 누르세요');
            byId('skyfall-choices').replaceChildren();
            words.forEach((word) => word.classList.remove('selected'));
        },
        removeWord(id) {
            words.get(id)?.remove();
            words.delete(id);
        },
        addWord(item, select) {
            const element = document.createElement('button');
            element.type = 'button';
            element.className = 'skyfall-word';
            if (item.elite) {
                element.classList.add('skyfall-elite');
                element.setAttribute('aria-label', `엘리트 악당 ${item.prompt}`);
            }
            element.textContent = item.prompt;
            element.style.left = item.x + '%';
            element.style.top = item.y * 100 + '%';
            element.addEventListener('click', select);
            words.set(item.id, element);
            byId('skyfall-field').append(element);
        },
        moveWord(id, y) {
            const word = words.get(id);
            if (word) word.style.top = y * 100 + '%';
        },
        choice(item, choose) {
            words.forEach((word, id) => word.classList.toggle('selected', id === item.id));
            setText(
                'skyfall-prompt',
                item.prompt + '의 ' + (item.answerKey === 'meaning' ? '뜻은?' : '영어 단어는?')
            );
            const choices = byId('skyfall-choices');
            choices.replaceChildren();
            item.options.forEach((option) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'skyfall-choice';
                button.textContent = option;
                button.addEventListener('click', () => choose(option));
                choices.append(button);
            });
        },
        attack(id) {
            const word = words.get(id);
            if (!word) return;
            effect('skyfall-projectile', word, 360);
            effect('skyfall-hit', word, 620);
            sound?.play('impact', {}, 'skyfall');
        },
        damage() {
            sound?.play('hurt', {}, 'skyfall');
            const field = byId('skyfall-field');
            field.classList.remove('skyfall-damaged');
            void field.offsetWidth;
            field.classList.add('skyfall-damaged');
        },
        stop() {
            sound?.stop('skyfall');
            if (noticeTimer !== null) cancel(noticeTimer);
            noticeTimer = null;
            setText('skyfall-notice', '');
            pending.forEach(cancel);
            pending.clear();
            effects.forEach((element) => element.remove());
            effects.clear();
            words.forEach((word) => word.remove());
            words.clear();
            byId('skyfall-field').classList.remove('skyfall-damaged');
            view.clearChoice();
        },
        open() {
            closeScreen('skyfall-mode-modal', false);
            closeScreen('skyfall-result-modal', false);
            openScreen('skyfall-mode-game', false);
            syncLayout();
        },
        exit() {
            closeScreen('skyfall-mode-game', false);
            closeScreen('skyfall-result-modal', false);
            openScreen('title-screen', false);
            syncLayout();
        },
        result({ won, score, target, earned }) {
            setText('skyfall-result-title', won ? '총공세 승리!' : '총공세 종료');
            setText('skyfall-result-score', score + ' / ' + target);
            setText('skyfall-result-gold', '+' + earned);
            setText(
                'skyfall-result-detail',
                won
                    ? score === target
                        ? '내려오는 단어를 모두 막았습니다.'
                        : `모든 단어를 처리하고 오답 ${target - score}개로 통과했습니다.`
                    : '다시 도전해서 기록을 높여 보세요.'
            );
            openScreen('skyfall-result-modal', false);
            presentation?.complete({
                host: document.querySelector('#skyfall-result-modal .skyfall-result'),
                won,
                gold: earned,
            });
        },
    };
    return view;
}
