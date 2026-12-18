import { handler } from "./api.mjs";
Deno.serve(handler((key: string) => Deno.env.get(key), fetch));
