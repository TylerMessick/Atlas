/**
 * The ElevenLabs key from the server environment. The usual name is
 * ELEVENLABS_API_KEY; ELEVEN_LABS_API_KEY is accepted too, since it is an easy way to type it.
 */
export function elevenLabsKey(env = process.env) {
  return env.ELEVENLABS_API_KEY || env.ELEVEN_LABS_API_KEY || '';
}
