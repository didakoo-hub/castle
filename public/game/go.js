const [page, ...game] = location.search.slice(1).split("/");
const site = location.pathname.replace(/game\/(index\.html)?$/, "");
location.replace(site + (page ? `#/${page}/game/${game.join("/")}` : ""));
