// 지도에서 입장을 확인한 뒤 별도 시작 팝업 없이 전투로 이동한다.
const story = {
    day: null,
    closeIntro() {
        resetScreenOverlay('battle-mode-story-modal');
        storyJourney.cancelBattleReturn();
        storyJourney.open();
    },
    startBattle(day, questionType) {
        db.commitChanges({ lastSelectedDay: day });
        story.day = day;
        game.init({ mode: 'story', day, questionType });
    },

    /**
     * 엔딩 화면을 표시합니다
     * @param {boolean} win - 승리 여부
     */
    showEnding: (win) => {
        // 게임 타이머 정지
        if (game.timer) {
            clearInterval(game.timer);
            game.timer = null;
        }

        // 배경음악 정지
        const bgMusic = document.getElementById('background-music');
        if (bgMusic && !bgMusic.paused) {
            bgMusic.pause();
        }

        // 게임 오버 상태로 설정
        game.isProcessing = true;

        document.getElementById('battle-mode-game').style.display = 'none';

        // 결과 화면으로 이동 (스토리/모드 선택 오버레이 정리는 game.end가 담당)
        game.end(win);
    },
};
