/**
 * In-memory stand-in for the Tauri backend, used when the app runs in a plain
 * browser or in vitest (see call() in ./api.ts).
 *
 * STUB: the mock agent implements every command from prd.md section 9 here,
 * with the same names, argument keys, return shapes and AppError rejections
 * ({ code, message, existingId?, existingName? }) as the Rust side.
 */
export async function mockInvoke(cmd: string, args?: Record<string, unknown>): Promise<unknown> {
  void args;
  throw { code: "UNKNOWN", message: `mock not implemented: ${cmd}` };
}
