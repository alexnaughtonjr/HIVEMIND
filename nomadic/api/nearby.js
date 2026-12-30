import { handleApi } from "../lib/api.mjs";

export function GET(request) {
  return handleApi(request);
}
