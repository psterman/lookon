      (async () => {
        const params = new URLSearchParams(location.search);
        const src = params.get('src') || '';
        const poster = params.get('poster') || '';
        const video = document.getElementById('v');
        const status = document.getElementById('s');
        if (poster) video.poster = poster;
        if (!src) {
          status.textContent = '缺少视频地址';
          status.classList.add('err');
          return;
        }
        const setErr = (t) => {
          status.textContent = t;
          status.classList.add('err');
        };
        try {
          const res = await chrome.runtime.sendMessage({
            type: 'forum-video:fetch-media',
            payload: { url: src },
          });
          if (!res || !res.ok || (!res.objectUrl && !res.base64 && !res.buffer)) {
            video.src = src;
            status.textContent = '直链播放（回退）';
            return;
          }
          if (res.objectUrl) {
            // The URL is created by the extension offscreen document. Copy it
            // into this window's own blob URL before assigning it to <video>.
            const copied = await fetch(res.objectUrl).then((r) => r.blob());
            video.src = URL.createObjectURL(copied);
          } else {
            const raw = res.base64 || '';
            const binary = atob(raw);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const blob = new Blob([bytes], { type: res.type || 'video/mp4' });
            video.src = URL.createObjectURL(blob);
          }
          status.textContent = '竖屏播放';
          video.play().catch(() => {});
        } catch (e) {
          try {
            video.src = src;
            status.textContent = '直链播放';
          } catch {
            setErr(String((e && e.message) || e || '加载失败'));
          }
        }
      })();

