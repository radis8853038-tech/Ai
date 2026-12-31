(() => {
  'use strict';

  const configurations = {
    jszip: {
      global: 'JSZip',
      urls: [
        'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
        'https://unpkg.com/jszip@3.10.1/dist/jszip.min.js'
      ]
    },
    mermaid: {
      global: 'mermaid',
      urls: [
        'https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js',
        'https://unpkg.com/mermaid@11.4.1/dist/mermaid.min.js'
      ]
    }
  };
  const pending = new Map();

  function load(name) {
    const config = configurations[name];
    if (!config) return Promise.reject(new Error('UNKNOWN_SCRIPT'));
    if (window[config.global]) return Promise.resolve(window[config.global]);
    if (pending.has(name)) return pending.get(name);
    const promise = (async () => {
      for (const url of config.urls) {
        let script;
        try {
          await new Promise((resolve, reject) => {
            script = document.createElement('script');
            script.src = url;
            script.async = true;
            script.dataset.quasarLazy = name;
            script.onload = () => resolve();
            script.onerror = () => {
              script.remove();
              reject(new Error('SCRIPT_LOAD_FAILED'));
            };
            document.head.append(script);
          });
          if (window[config.global]) return window[config.global];
          script.remove();
        } catch (error) {}
      }
      throw new Error(`${name.toUpperCase()}_UNAVAILABLE`);
    })();
    pending.set(name, promise);
    promise.catch(() => pending.delete(name));
    return promise;
  }

  window.QuasarLazyLoad = Object.freeze({ load });
})();
