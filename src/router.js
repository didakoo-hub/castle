import { createRouter, createWebHashHistory } from "vue-router";
import { DEV_PAGES } from "virtual:dev-pages";
import { PAGES } from "./pages.js";
import GridPage from "./views/GridPage.vue";

const restartPath = (path) => `${path === "/" ? "" : path}/restart`;

function restartShownPage(to, from) {
    const restart = from.matched.length > 0 ? from.meta.restart : null;
    return !restart || restart === to.path ? true : { path: restart, replace: true };
}

const SERVED = [...PAGES, ...DEV_PAGES];

const SAVE_KEYS = PAGES.flatMap((page) => page.saveKey ?? []);

function forgetGames() {
    for (const key of SAVE_KEYS) {
        try {
            localStorage.removeItem(key);
        } catch {
        }
    }
}

const pageRoutes = (path, props) => [
    { path, component: GridPage, props, meta: { restart: restartPath(path) } },
    {
        path: restartPath(path),
        component: GridPage,
        props: { ...props, restartTo: props.saveKey ? "/" : path },
        meta: { restart: restartPath(path) },
        beforeEnter: path === "/" ? [restartShownPage, forgetGames] : forgetGames,
    },
    ...(props.saveKey
        ? [
              {
                  path: `${path}/game/:day/:moves?`,
                  component: GridPage,
                  props: ({ params }) => ({
                      ...props,
                      gameLink: { path, day: params.day, moves: params.moves ?? "" },
                  }),
                  meta: { restart: restartPath(path) },
              },
          ]
        : []),
];

export const router = createRouter({
    history: createWebHashHistory(),
    routes: [
        ...SERVED.flatMap(({ path, ...props }) => pageRoutes(path, props)),
        { path: "/big-size", redirect: "/6x7" },
        { path: "/big-size/restart", redirect: "/6x7/restart" },
        { path: "/:pathMatch(.*)*", redirect: "/" },
    ],
});
