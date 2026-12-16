import * as THREE from 'three';
import { RiverAudio } from './audio.js';

async function bootRiverline() {
  try {
    const response = await fetch(new URL('./main-core.gz.b64', import.meta.url));
    if (!response.ok) throw new Error('Could not load the game scene (' + response.status + ')');
    const encoded = (await response.text()).trim();
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    if (!('DecompressionStream' in window)) throw new Error('This browser needs gzip decompression support.');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const source = await new Response(stream).text();
    new Function('THREE', 'RiverAudio', source)(THREE, RiverAudio);
  } catch (error) {
    console.error('RIVERLINE boot failed:', error);
    const loading = document.getElementById('loading');
    if (loading) {
      loading.innerHTML = '<div class="loader-mark">!</div><strong>THE RIVER COULD NOT LOAD</strong><span style="max-width:310px;text-align:center;line-height:1.6">' + String(error.message || error) + '</span><span>Refresh the page and try again.</span>';
    }
  }
}
bootRiverline();
