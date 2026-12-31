/** Xiaohongshu note media extraction — regression for 144ffa9 download failure. */
import assert from 'node:assert/strict';
import '../src/forum-vdir/forum-sites.js';
import '../src/forum-vdir/forum-vdir-parse.js';

const Parse = globalThis.LookonForumVdirParse;
assert.ok(Parse?.extractXhsMedia);

const noteId = '6b30b835000000002a006eb4';
const pageUrl = `https://www.xiaohongshu.com/explore/${noteId}?xsec_token=KEEP&xsec_source=pc_feed`;
const wrap = (state) =>
  `<script>window.__INITIAL_STATE__=${JSON.stringify(state)};</script>`;

// Current PC shape: note.noteDetailMap[id].note, origin + h264 master/backup.
// DOM video is a blob: MSE URL and must not win over real candidates.
const current = wrap({
  note: {
    noteDetailMap: {
      [noteId]: {
        note: {
          noteId,
          type: 'video',
          title: 't',
          imageList: [{ urlDefault: 'http://sns-webpic-qc.xhscdn.com/cover.jpg' }],
          video: {
            consumer: { originVideoKey: 'abc/def.mp4' },
            media: {
              stream: {
                h264: [
                  { masterUrl: 'https://sns-video-qc.xhscdn.com/low.mp4', videoBitrate: 500 },
                  {
                    masterUrl: 'https://sns-video-qc.xhscdn.com/high.mp4',
                    backupUrls: ['https://sns-bak-v1.xhscdn.com/high.mp4'],
                    videoBitrate: 2000,
                  },
                ],
              },
            },
          },
        },
      },
      // A recommended note must not be picked over the current one.
      aaaaaaaaaaaaaaaaaaaaaaaa: {
        note: { noteId: 'aaaaaaaaaaaaaaaaaaaaaaaa', type: 'video', video: { consumer: { originVideoKey: 'wrong.mp4' } } },
      },
    },
  },
});
const media = Parse.extractXhsMedia(current, pageUrl, 'blob:https://www.xiaohongshu.com/xyz');
assert.equal(media.noteId, noteId);
assert.equal(media.videoUrl, 'https://sns-video-bd.xhscdn.com/abc/def.mp4');
assert.ok(media.videoUrls.includes('https://sns-video-qc.xhscdn.com/high.mp4'));
assert.ok(media.videoUrls.includes('https://sns-bak-v1.xhscdn.com/high.mp4'));
assert.ok(!media.videoUrls.some((u) => u.startsWith('blob:') || u.includes('wrong')));
assert.equal(media.coverUrl, 'https://sns-webpic-qc.xhscdn.com/cover.jpg');

// Escaped state (what the page actually ships): \u002F everywhere, bare undefined.
const escaped =
  '<script>window.__INITIAL_STATE__={"noteData":{"data":{"noteData":{' +
  `"noteId":"${noteId}","type":"video","title":"old","desc":undefined,` +
  '"video":{"media":{"stream":{"h264":[{"masterUrl":"https:\\u002F\\u002Fsns-video-hw.xhscdn.com\\u002Fa.mp4"}]}}}}}}};</script>';
const legacy = Parse.extractXhsMedia(escaped, pageUrl, '');
assert.equal(legacy.videoUrl, 'https://sns-video-hw.xhscdn.com/a.mp4');

// mediaV2 JSON string only.
const v2 = Parse.extractXhsMedia(
  wrap({
    noteData: {
      data: {
        noteData: {
          noteId,
          type: 'video',
          video: {
            mediaV2: JSON.stringify({
              video: { media: { stream: { h264: [{ masterUrl: 'https://sns-video-qn.xhscdn.com/v2.mp4' }] } } },
            }),
          },
        },
      },
    },
  }),
  pageUrl,
  '',
);
assert.equal(v2.videoUrl, 'https://sns-video-qn.xhscdn.com/v2.mp4');

// Image note: no video candidates, cover still resolved.
const img = Parse.extractXhsMedia(
  wrap({
    noteData: {
      data: {
        noteData: { noteId, type: 'normal', imageList: [{ url: 'https://sns-img-qc.xhscdn.com/x.jpg' }] },
      },
    },
  }),
  pageUrl,
  'blob:https://www.xiaohongshu.com/xyz',
);
assert.equal(img.videoUrl, '');
assert.equal(img.coverUrl, 'https://sns-img-qc.xhscdn.com/x.jpg');

// Real PC shape (2026-12-31): no consumer/originVideoKey, stream keys are
// EF4/EF5/EF6/EF7, masterUrl is http:// on sns-video-v4.
const ef = Parse.extractXhsMedia(
  wrap({
    note: {
      noteDetailMap: {
        [noteId]: {
          note: {
            noteId,
            type: 'video',
            imageList: [{ urlDefault: 'http://sns-webpic-qc.xhscdn.com/c.jpg' }],
            video: {
              media: {
                stream: {
                  EF7: [],
                  EF4: [{ masterUrl: 'http://sns-video-v4.xhscdn.com/a_259.mp4?sign=x', backupUrls: ['http://sns-bak-v1.xhscdn.com/a_259.mp4'], width: 720, height: 1280, videoBitrate: 1751231 }],
                  EF6: [],
                  EF5: [
                    { masterUrl: 'http://sns-video-v4.xhscdn.com/a_537.mp4?sign=y', width: 720, height: 1280, videoBitrate: 982874 },
                    { masterUrl: 'http://sns-video-v4.xhscdn.com/a_538.mp4?sign=z', backupUrls: ['http://sns-bak-v6.xhscdn.com/a_538.mp4'], width: 1080, height: 1920, videoBitrate: 1488371 },
                  ],
                },
              },
            },
          },
        },
      },
    },
  }),
  pageUrl,
  'blob:https://www.xiaohongshu.com/xyz',
);
// Default is free + compatible: EF4/h264 first, HEVC 1080 stays a candidate.
assert.equal(ef.videoUrl, 'https://sns-video-v4.xhscdn.com/a_259.mp4?sign=x');
assert.ok(ef.videoUrls.includes('https://sns-video-v4.xhscdn.com/a_538.mp4?sign=z'));
assert.ok(ef.videoUrls.includes('https://sns-bak-v6.xhscdn.com/a_538.mp4'));
assert.ok(ef.videoUrls.includes('https://sns-video-v4.xhscdn.com/a_259.mp4?sign=x'));

console.log('test-xhs-video-download: ok');

// Feed token: item-level xsecToken, not the user token inside noteCard.
{
  const tid = '6b236cae000000000401d539';
  const state = { feed: { feeds: [{ id: tid, modelType: 'note', noteCard: { type: 'video', user: { xsecToken: 'USER_TOKEN' } }, xsecToken: 'NOTE_TOKEN' }] } };
  const html = '<script>window.__INITIAL_STATE__=' + JSON.stringify(state) + '</script>';
  assert.equal(Parse.extractXhsToken(html, tid), 'NOTE_TOKEN');
  assert.equal(Parse.extractXhsToken(html, '000000000000000000000000'), '');
  // Card href query is the list-page source of truth when state is sparse.
  const auth = Parse.xhsAuthFromUrl(
    `https://www.xiaohongshu.com/explore/${tid}?xsec_token=CARD_TOKEN&xsec_source=pc_feed`,
  );
  assert.equal(auth.token, 'CARD_TOKEN');
  assert.equal(auth.source, 'pc_feed');
  const fromHref = Parse.extractXhsToken(
    `<a href="/explore/${tid}?xsec_token=HREF_TOKEN&xsec_source=pc_feed">x</a>`,
    tid,
  );
  assert.equal(fromHref, 'HREF_TOKEN');
  const media = Parse.extractXhsMediaFromNote({
    title: 'x',
    cover: { urlDefault: 'http://sns-webpic-qc.xhscdn.com/c.jpg' },
    video: {
      media: {
        stream: {
          EF5: [{ masterUrl: 'http://sns-video-v4.xhscdn.com/hevc.mp4' }],
          EF4: [{
            masterUrl: 'http://sns-video-v4.xhscdn.com/h264.mp4',
            backupUrls: ['http://sns-bak-v1.xhscdn.com/h264.mp4'],
          }],
        },
      },
    },
  });
  assert.match(media.videoUrl, /h264\.mp4$/);
  assert.equal(media.videoUrls.length, 3);
  assert.equal(media.coverUrl, 'https://sns-webpic-qc.xhscdn.com/c.jpg');
}

// List feed from __INITIAL_STATE__: covers + note tokens (no DOM lazy imgs).
{
  const { existsSync } = await import('node:fs');
  const { dirname, join } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const dir = dirname(fileURLToPath(import.meta.url));
  const linkedomPath = join(dir, '../.tools/node_modules/linkedom/worker.js');
  assert.ok(existsSync(linkedomPath), 'install linkedom under .tools for this check');
  const { parseHTML } = await import(pathToFileURL(linkedomPath).href);
  const tid = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const state = {
    feed: {
      feeds: [
        {
          id: tid,
          modelType: 'note',
          xsecToken: 'LIST_TOKEN',
          noteCard: {
            displayTitle: '封面笔记',
            cover: { urlDefault: 'http://sns-webpic-qc.xhscdn.com/face.jpg' },
            interactInfo: { likedCount: '128', commentCount: '12', collectedCount: '34' },
            user: { nickname: '作者甲', avatar: 'http://sns-avatar-qc.xhscdn.com/a.jpg', fans: '1.2万' },
          },
        },
      ],
    },
  };
  const html =
    '<html><body><script>window.__INITIAL_STATE__=' +
    JSON.stringify(state) +
    '</script></body></html>';
  const { document } = parseHTML(html);
  const page = Parse.parsePage(document, 'https://www.xiaohongshu.com/explore');
  assert.equal(page.threads.length, 1);
  assert.equal(page.threads[0].tid, tid);
  assert.equal(page.threads[0].coverUrl, 'https://sns-webpic-qc.xhscdn.com/face.jpg');
  assert.equal(page.threads[0].xsecToken, 'LIST_TOKEN');
  assert.equal(page.threads[0].author, '作者甲');
  assert.equal(page.threads[0].likes, 128);
  assert.equal(page.threads[0].replies, 12);
  assert.equal(page.threads[0].collects, 34);
  assert.equal(page.threads[0].fansLabel, '1.2万');
  assert.match(page.threads[0].url, /xsec_token=LIST_TOKEN/);
  assert.equal(
    Parse.xhsNoteUrl(tid, 'TOK', 'pc_feed'),
    `https://www.xiaohongshu.com/explore/${tid}?xsec_token=TOK&xsec_source=pc_feed`,
  );
  const hots = Parse.xhsHotCommentsFromNote({
    comments: [
      { content: '好用！', likeCount: 9, user: { nickname: '评友' } },
      { content: '已下单', likedCount: 3, user: { nickName: '路人' } },
      // Spider_XHS /api/sns/web/v2/comment/page shape
      { content: '收藏了', like_count: '5', user: { nickname: '协议评' } },
    ],
  }, 3);
  assert.equal(hots.length, 3);
  assert.equal(hots[0].author, '评友');
  assert.equal(hots[0].likes, 9);
  assert.equal(hots[2].likes, 5);
  assert.match(hots[0].text, /好用/);
}

// Note detail: prefer live window.__INITIAL_STATE__ over a stale feed script tag
// (SPA in-place open — sidebar + floating rail both read this parse).
{
  const { existsSync } = await import('node:fs');
  const { dirname, join } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const dir = dirname(fileURLToPath(import.meta.url));
  const linkedomPath = join(dir, '../.tools/node_modules/linkedom/worker.js');
  assert.ok(existsSync(linkedomPath), 'install linkedom under .tools for this check');
  const { parseHTML } = await import(pathToFileURL(linkedomPath).href);
  const tid = 'bbbbbbbbbbbbbbbbbbbbbbbb';
  const staleScript = wrap({
    feed: {
      feeds: [
        {
          id: 'cccccccccccccccccccccccc',
          modelType: 'note',
          noteCard: { displayTitle: '旧卡片', cover: { urlDefault: 'http://sns-webpic-qc.xhscdn.com/old.jpg' } },
        },
      ],
    },
  });
  const live = {
    note: {
      noteDetailMap: {
        [tid]: {
          note: {
            noteId: tid,
            type: 'normal',
            title: '仅仅 431KB',
            desc: '锤子日历',
            imageList: [{ urlDefault: 'http://sns-webpic-qc.xhscdn.com/cal.jpg' }],
            interactInfo: { likedCount: '200', commentCount: '82', collectedCount: '145' },
            user: { nickname: '样样稀松的魏哥', userId: 'dddddddddddddddddddddddd' },
          },
        },
      },
    },
  };
  // Vue-ref shaped live state (note / noteDetailMap wrapped in { value }).
  const liveRef = {
    note: {
      value: {
        noteDetailMap: {
          value: {
            [tid]: {
              value: {
                note: {
                  value: live.note.noteDetailMap[tid].note,
                },
              },
            },
          },
        },
      },
    },
  };
  const html =
    `<html><body>${staleScript}` +
    `<div id="noteContainer">` +
    `<div class="title" id="detail-title">仅仅 431KB</div>` +
    `<div class="author-wrapper"><span class="name">样样稀松的魏哥</span></div>` +
    `<div class="engage-bar">` +
    `<span class="like-wrapper"><span class="count">200</span></span>` +
    `<span class="collect-wrapper"><span class="count">145</span></span>` +
    `<span class="chat-wrapper"><span class="count">82</span></span>` +
    `</div></div></body></html>`;
  const { document } = parseHTML(html);
  const prev = globalThis.__INITIAL_STATE__;
  try {
    globalThis.__INITIAL_STATE__ = liveRef;
    const page = Parse.parsePage(document, `https://www.xiaohongshu.com/explore/${tid}`);
    assert.equal(page.kind, 'xhs-note');
    assert.equal(page.threads.length, 1);
    assert.equal(page.threads[0].tid, tid);
    assert.equal(page.threads[0].coverUrl, 'https://sns-webpic-qc.xhscdn.com/cal.jpg');
    assert.equal(page.threads[0].likes, 200);
    assert.equal(page.threads[0].replies, 82);
    assert.equal(page.threads[0].collects, 145);
    assert.equal(page.threads[0].author, '样样稀松的魏哥');
  } finally {
    if (prev === undefined) delete globalThis.__INITIAL_STATE__;
    else globalThis.__INITIAL_STATE__ = prev;
  }
}

// Note detail DOM fallback when state is empty (script + window both miss).
{
  const { existsSync } = await import('node:fs');
  const { dirname, join } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const dir = dirname(fileURLToPath(import.meta.url));
  const linkedomPath = join(dir, '../.tools/node_modules/linkedom/worker.js');
  assert.ok(existsSync(linkedomPath), 'install linkedom under .tools for this check');
  const { parseHTML } = await import(pathToFileURL(linkedomPath).href);
  const tid = 'eeeeeeeeeeeeeeeeeeeeeeee';
  const html =
    `<html><body>` +
    `<div id="noteContainer">` +
    `<img class="note-slider" src="https://sns-webpic-qc.xhscdn.com/dom-cover.jpg" />` +
    `<div class="title" id="detail-title">DOM标题</div>` +
    `<div class="author-wrapper"><span class="name">DOM作者</span></div>` +
    `<div class="engage-bar">` +
    `<span class="like-wrapper"><span class="count">11</span></span>` +
    `<span class="collect-wrapper"><span class="count">22</span></span>` +
    `<span class="chat-wrapper"><span class="count">33</span></span>` +
    `</div></div></body></html>`;
  const { document } = parseHTML(html);
  const prev = globalThis.__INITIAL_STATE__;
  try {
    delete globalThis.__INITIAL_STATE__;
    const page = Parse.parsePage(document, `https://www.xiaohongshu.com/explore/${tid}`);
    assert.equal(page.threads[0].tid, tid);
    assert.equal(page.threads[0].coverUrl, 'https://sns-webpic-qc.xhscdn.com/dom-cover.jpg');
    assert.equal(page.threads[0].likes, 11);
    assert.equal(page.threads[0].collects, 22);
    assert.equal(page.threads[0].replies, 33);
    assert.equal(page.threads[0].author, 'DOM作者');
    assert.equal(page.threads[0].xhsMetricsHydrated, true);
  } finally {
    if (prev === undefined) delete globalThis.__INITIAL_STATE__;
    else globalThis.__INITIAL_STATE__ = prev;
  }
}

// Explicit 评/藏 = 0 from engage bar must stay "0" (not unknown —).
{
  const { existsSync } = await import('node:fs');
  const { dirname, join } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const dir = dirname(fileURLToPath(import.meta.url));
  const linkedomPath = join(dir, '../.tools/node_modules/linkedom/worker.js');
  assert.ok(existsSync(linkedomPath), 'install linkedom under .tools for this check');
  const { parseHTML } = await import(pathToFileURL(linkedomPath).href);
  const tid = 'ffffffffffffffffffffffff';
  const html =
    `<html><body><div id="noteContainer">` +
    `<div class="title" id="detail-title">零评笔记</div>` +
    `<div class="engage-bar">` +
    `<span class="like-wrapper"><span class="count">28</span></span>` +
    `<span class="collect-wrapper"><span class="count">33</span></span>` +
    `<span class="chat-wrapper"><span class="count">0</span></span>` +
    `</div></div></body></html>`;
  const { document } = parseHTML(html);
  const prev = globalThis.__INITIAL_STATE__;
  try {
    delete globalThis.__INITIAL_STATE__;
    const page = Parse.parsePage(document, `https://www.xiaohongshu.com/explore/${tid}`);
    assert.equal(page.threads[0].likes, 28);
    assert.equal(page.threads[0].collects, 33);
    assert.equal(page.threads[0].replies, 0);
    assert.equal(page.threads[0].commentsLabel, '0');
    assert.equal(page.threads[0].collectsLabel, '33');
    assert.equal(page.threads[0].xhsMetricsHydrated, true);
    // Apply onto a stale rail card (likes-only list row).
    const stale = { tid, likes: 0, likesLabel: '', replies: 0, commentsLabel: '', collects: 0, collectsLabel: '' };
    assert.equal(Parse.xhsApplyLiveMetrics(stale, document, tid), true);
    assert.equal(stale.likes, 28);
    assert.equal(stale.collects, 33);
    assert.equal(stale.commentsLabel, '0');
  } finally {
    if (prev === undefined) delete globalThis.__INITIAL_STATE__;
    else globalThis.__INITIAL_STATE__ = prev;
  }
}
