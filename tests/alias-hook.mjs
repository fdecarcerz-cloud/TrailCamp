// Para las pruebas: resuelve los imports "@/lib/x" del proyecto como lo hace Next
// ("@/" = la raíz del proyecto) y les agrega la extensión ".ts" o ".tsx".
import { existsSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { pathToFileURL } from "node:url";

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    const base = resolvePath(process.cwd(), specifier.slice(2));
    const file = [`${base}.ts`, `${base}.tsx`, base].find((f) => existsSync(f));
    if (file) return next(pathToFileURL(file).href, context);
  }
  return next(specifier, context);
}
