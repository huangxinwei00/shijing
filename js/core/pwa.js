let registrationPromise;

export function registerPwa() {
  if (!navigator.serviceWorker || !window.isSecureContext || !/^https?:$/.test(location.protocol)) {
    return Promise.resolve(null);
  }
  registrationPromise ??= navigator.serviceWorker
    .register(new URL('../../sw.js', import.meta.url))
    .catch(() => {
      registrationPromise = undefined;
      return null;
    });
  return registrationPromise;
}

async function sendCommand(type, onProgress) {
  const registration = await registerPwa();
  if (!registration) throw new Error('当前浏览器或站点无法使用离线缓存。');
  if (!registration.active) {
    await new Promise((resolve, reject) => {
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        reject(new Error('离线组件未就绪。请联网刷新后重试。'));
      }, 15_000);
      navigator.serviceWorker.ready.then(() => {
        clearTimeout(timer);
        if (!timedOut) resolve();
      });
    });
  }
  const worker = navigator.serviceWorker.controller || registration.active;
  if (!worker) throw new Error('离线组件未就绪。请联网刷新后重试。');

  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    let timer;
    function stop() {
      clearTimeout(timer);
      channel.port1.close();
    }
    function resetTimer() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        stop();
        reject(new Error('离线缓存响应超时，请重试。'));
      }, 30_000);
    }
    resetTimer();
    channel.port1.onmessage = ({ data }) => {
      if (data.progress) {
        resetTimer();
        onProgress?.(data.progress);
        return;
      }
      stop();
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    };
    try {
      worker.postMessage({ type }, [channel.port2]);
    } catch (error) {
      stop();
      reject(error);
    }
  });
}

export const getOfflineStatus = () => sendCommand('status');
export const downloadOfflineBook = (onProgress) => sendCommand('download', onProgress);
export const clearOfflineBook = () => sendCommand('clear');
