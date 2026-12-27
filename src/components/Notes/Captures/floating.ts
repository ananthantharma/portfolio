// The small window with the controls that stays over the app being scrolled, and a clock that isn't slowed down behind it.

export interface Floating {
  dot: HTMLElement;
  part: HTMLElement;
  pause: HTMLButtonElement;
  status: HTMLElement;
  warn: HTMLElement;
  win: Window;
}
interface PictureInPicture {
  requestWindow(size: {height: number; width: number}): Promise<Window>;
}
const pictureInPicture = () => (window as unknown as {documentPictureInPicture?: PictureInPicture}).documentPictureInPicture;
export const canFloat = () => typeof window !== 'undefined' && !!pictureInPicture();

/** Must be called straight from a click. Null where the browser can't do it, or wouldn't. */
export async function openFloating(on: {closed: () => void; pause: () => void; stop: () => void}): Promise<Floating | null> {
  try {
    const win = await pictureInPicture()?.requestWindow({height: 190, width: 320});
    if (!win) return null;
    const d = win.document;
    d.title = 'Scroll capture';
    // A page of its own: the site's styles and colour names don't reach it
    d.body.innerHTML = `
      <style>
        body { margin: 0; background: #fff; color: #17201a; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; }
        main { box-sizing: border-box; display: flex; flex-direction: column; gap: 5px; min-height: 100vh; padding: 12px 14px; }
        header { display: flex; align-items: center; gap: 8px; }
        #dot { width: 8px; height: 8px; border-radius: 50%; background: #b3261e; }
        #dot[data-paused="true"] { background: #aab3ac; }
        strong { font-weight: 600; font-variant-numeric: tabular-nums; }
        p { min-height: 17px; margin: 0; color: #505b53; font-size: 12px; }
        #warn { color: #8a5a00; }
        footer { display: flex; gap: 8px; margin-top: auto; }
        button { flex: 1; height: 32px; border: 1px solid #d3dad4; border-radius: 8px; background: #fff; color: #37413a; font: inherit; font-weight: 500; cursor: pointer; }
        button:hover { background: #f3f6f3; }
        button:focus-visible { outline: 2px solid #2c5f43; outline-offset: 1px; }
        #stop { flex: 1.4; border-color: #2c5f43; background: #2c5f43; color: #fff; }
        #stop:hover { background: #234d36; }
      </style>
      <main>
        <header><span id="dot"></span><strong id="status">Capturing</strong></header>
        <p id="part"></p>
        <p id="warn" role="status"></p>
        <footer><button id="pause" type="button">Pause</button><button id="stop" type="button">Stop and save</button></footer>
      </main>`;
    const find = (id: string) => d.getElementById(id) as HTMLElement;
    const pause = find('pause') as HTMLButtonElement;
    pause.onclick = on.pause;
    find('stop').onclick = on.stop;
    win.addEventListener('pagehide', on.closed);
    return {dot: find('dot'), part: find('part'), pause, status: find('status'), warn: find('warn'), win};
  } catch {
    return null;
  }
}

// A timer in a worker keeps ticking at full speed while this tab sits behind the app you're scrolling.
// It is also the clock for everything time-based here, since page timers get slowed down in the background.
export function makeTicker(onTick: () => void) {
  const url = URL.createObjectURL(new Blob(['let t=null;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}'], {type: 'text/javascript'}));
  const worker = new Worker(url);
  worker.onmessage = onTick;
  return {
    end() {
      worker.terminate();
      URL.revokeObjectURL(url);
    },
    start: (ms: number) => worker.postMessage(ms),
  };
}
export type Ticker = ReturnType<typeof makeTicker>;
