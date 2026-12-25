import { build } from "esbuild";
import fs from "node:fs";
import { gzipSync } from "node:zlib";
const offline = !!process.argv[2];
const font = fs
  .readFileSync(
    "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  )
  .toString("base64");
const js = (
  await build({
    entryPoints: ["src/main.tsx"],
    bundle: true,
    minify: true,
    write: false,
    define: {
      READER: JSON.stringify(offline ? "" : process.env.READER_KEY || ""),
      API: JSON.stringify(offline ? "" : process.env.API_URL || ""),
    },
  })
).outputFiles[0].text;
const licenses = [
  "@fontsource-variable/inter",
  "react",
  "react-dom",
  "scheduler",
  "lucide-react",
  "papaparse",
  "decimal.js",
]
  .map((name) => {
    const dir = "node_modules/" + name;
    const file = fs.readdirSync(dir).find((f) => /^licen/i.test(f));
    return name + "\n" + fs.readFileSync(dir + "/" + file, "utf8");
  })
  .join("\n\n")
  .replaceAll("--", "–");
const data = offline
  ? gzipSync(fs.readFileSync(process.argv[2])).toString("base64")
  : "";
fs.mkdirSync("dist", { recursive: true });
fs.writeFileSync(
  process.argv[3] || "dist/index.html",
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relay | AI usage analytics</title><style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font});font-weight:100 900}${fs.readFileSync("src/style.css", "utf8")}</style></head><body><div id="root">Loading usage records…</div><script id="fixture" type="text/plain">${data}</script><script>${js.replaceAll("</script", "<\\/script")}</script></body></html><!--\n${licenses}\n-->`,
);
