"use strict";
const path = require("path");
const express = require("express");
const http = require("http");
const app = express();
app.use(require("cookie-parser")());
// M10: limit body zmniejszony z 50 MB do 1 MB — panel nie ma endpointów
// POST z dużym body (tylko GET / i /docs oraz pliki statyczne).
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true }));
// M10: helmet włączony z domyślną konfiguracją (wcześniej wszystkie
// zabezpieczenia były wyłączone: false przy każdej opcji). Domyślne CSP
// jest bezpieczne dla tej aplikacji: skrypty są same-origin (/assets,
// /js), nie ma skryptów inline ani inline handlerów, a style inline są
// dozwolone przez domyślne style-src ('unsafe-inline').
app.use(require("helmet")());
app.use(require("compression")());
const server = http.createServer(app);

module.exports = (conn, r) => {
    app.engine(".html", require("ejs").__express);
    app.set("views", path.join(__dirname, "../frontend"));
    app.set("view engine", "html");

    app.get("/", (req, res) => {
        res.render("html/main.html", {});
    });

    app.get("/docs", (req, res) => {
        res.render("html/docs.html", {});
    });

    app.use("/css", express.static(path.join(__dirname, "../frontend/css")));
    app.use("/js", express.static(path.join(__dirname, "../frontend/js")));
    app.use("/assets", express.static(path.join(__dirname, "../assets")));

    const listener = server.listen(process.env.PORT || 8080, () => {
        console.log("Panel uruchomiony na porcie " + listener.address().port);
    });
}