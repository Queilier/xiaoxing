import VodModule, { GetPlayInfoRequest } from '@alicloud/vod20170321';
import { $OpenApiUtil } from '@alicloud/openapi-core';

export const ALIYUN_VIDEOS = Object.freeze({
  bubble: 'c019c36dffa771f1a6e2e7e6f5680102',
  smoke: '70a9c96dffa771f18da0e7f6c5590102',
});
const VodClient = VodModule.default || VodModule;
class PlaybackError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

// Only these two research videos can be requested. Credentials never leave the server.
export function createPlaybackResolver({ env = process.env, now = Date.now, client, createClient = config => new VodClient(config) } = {}) {
  const cache = new Map(), pending = new Map();
  return async function resolve(topic) {
    if (!Object.hasOwn(ALIYUN_VIDEOS, topic)) throw new PlaybackError('未知科学视频。', 400);
    const cached = cache.get(topic);
    if (cached && cached.expiresAt > now() + 60000) return cached;
    if (pending.has(topic)) return pending.get(topic);
    if (!client) {
      if (!env.ALIYUN_ACCESS_KEY_ID || !env.ALIYUN_ACCESS_KEY_SECRET) {
        throw new PlaybackError('阿里云视频尚未配置服务端授权，请先使用原有播放器。', 503);
      }
      const region = env.ALIYUN_VOD_REGION_ID || 'cn-shanghai';
      if (!/^[a-z]{2}-[a-z]+(?:-\d+)?$/.test(region)) throw new Error('Invalid VOD region');
      client = createClient(new $OpenApiUtil.Config({
        accessKeyId: env.ALIYUN_ACCESS_KEY_ID, accessKeySecret: env.ALIYUN_ACCESS_KEY_SECRET,
        securityToken: env.ALIYUN_SECURITY_TOKEN || undefined,
        regionId: region, endpoint: `vod.${region}.aliyuncs.com`,
        connectTimeout: 5000, readTimeout: 10000,
      }));
    }
    const task = (async () => {
      const started = now();
      const result = await client.getPlayInfo(new GetPlayInfoRequest({
        videoId: ALIYUN_VIDEOS[topic], formats: 'mp4', streamType: 'video',
        outputType: 'oss', authTimeout: 3600,
      }));
      const body = result.body;
      const streams = body?.playInfoList?.playInfo || [];
      const stream = streams.find(item => item.format === 'mp4' && !item.encrypt &&
        (/^(https?:)\/\/[^/]+\.aliyuncs\.com\//.test(item.playURL || '')) && (!item.status || item.status === 'Normal'));
      if (!stream || (body.videoBase?.status && body.videoBase.status !== 'Normal')) {
        throw new Error('No playable HTTPS MP4');
      }
      const url = new URL(stream.playURL);
      url.protocol = 'https:';
      const signedExpiry = Number(url.searchParams.get('Expires')) * 1000;
      const expiresAt = Math.min(started + 3600000, signedExpiry || Infinity);
      if (expiresAt <= now() + 60000) throw new Error('Playback URL expires too soon');
      const value = { url: url.href, expiresAt };
      cache.set(topic, value);
      return value;
    })();
    pending.set(topic, task);
    try { return await task; } finally { pending.delete(topic); }
  };
}

export function installAliyunVod(app, resolve = createPlaybackResolver()) {
  app.get('/api/video-playback', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const started = performance.now();
    try {
      const result = await resolve(req.query.topic);
      res.set('Server-Timing', `vod;dur=${(performance.now() - started).toFixed(1)}`);
      res.json(result);
    } catch (error) {
      // SDK errors can contain signed URLs/request details. Never log or return them.
      const known = error instanceof PlaybackError;
      res.status(known ? error.status : 502).json({ error: known ? error.message : '暂时无法获取阿里云视频地址，请重试或使用原始视频。' });
    }
  });
}
