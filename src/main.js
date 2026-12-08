import { createApp } from "vue";
import App from "./App.vue";
import { installGamepad } from "./gamepad.js";
import { router } from "./router.js";
import "./style.css";

const LOADER_MS = 2000;

function loaderShownAt() {
    const reveal = document.querySelector(".loader")?.getAnimations?.()[0];
    if (!reveal || reveal.startTime === null) {
        return null;
    }
    const shownAt = reveal.startTime + reveal.effect.getComputedTiming().delay;
    return shownAt <= document.timeline.currentTime ? shownAt : null;
}

const app = createApp(App).use(router);
function start() {
    app.mount("#app");
    installGamepad();
}
const shownAt = loaderShownAt();
const wait = shownAt === null ? 0 : shownAt + LOADER_MS - document.timeline.currentTime;
if (wait > 0) {
    setTimeout(start, wait);
} else {
    start();
}
