/*
 * Whether this visitor gets the 3D walk, a download of about 1.2 MB. On a slow
 * connection, on data saver or without a graphics card WebGL 2 can use, they
 * get the same rooms as photographs (StillRooms.jsx). So does anyone who asked
 * for less motion; that is checked in HouseWalk.jsx, because it can change
 * while the page is open.
 */
let answer = null;

const SOFTWARE = /llvmpipe|swiftshader|software|basic render/i; // about one frame a second

const cardName = gl => {
    const name = gl.getParameter(gl.RENDERER);
    // Chrome and Safari only answer "WebKit WebGL" to that.
    const info = name === 'WebKit WebGL' && gl.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : name;
};

const hasGraphicsCard = () => {
    try {
        const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
        if (!gl) return false;
        const isReal = !SOFTWARE.test(cardName(gl));
        // Hand the context back at once: browsers only allow a few per page.
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return isReal;
    } catch {
        return false;
    }
};

export const canShow3d = () => {
    if (answer === null) {
        const { saveData, effectiveType } = navigator.connection || {}; // Chrome and Edge only
        const goEasy = saveData || /2g|3g/.test(effectiveType);
        answer = !goEasy && 'DecompressionStream' in window && hasGraphicsCard();
    }
    return answer;
};

/** It was tried and didn't work out. Show photographs until the page is reloaded. */
export const giveUpOn3d = () => { answer = false; };
