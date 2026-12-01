import "./styles/fonts.css";
import "./styles/main.css";
import { initAnalytics } from "./analytics";
import { initForm } from "./form";
import { bootGame, initGame } from "./game";
import { initLeaderboard, playBoard } from "./leaderboard";
import { initScroll } from "./scroll";
import { initReveals, initUI } from "./ui";

initAnalytics();
initUI();
initGame();
initScroll();
initForm();
initLeaderboard();
initReveals(playBoard);
bootGame();
