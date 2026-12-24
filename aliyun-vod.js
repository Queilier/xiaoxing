import VodModule, { GetPlayInfoRequest } from '@alicloud/vod20170321';
import { $OpenApiUtil } from '@alicloud/openapi-core';

export const ALIYUN_VIDEOS = Object.freeze({
  bubble: 'c019c36dffa771f1a6e2e7e6f5680102',
  smoke: '70a9c96dffa771f18da0e7f6c5590102',
});
const VodClient = VodModule.default || VodModule;
class PlaybackError extends Error {
  constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}

// Only these two research videos can be requested. Credentials never leave the server.
export function createPlaybackResolver({ env = process.env, now = Date.now, client, createClient = config => new VodClient(config) } = {}) {
  const cache = new Map(), pending = new Map();
  return async function resolve(topic) {
    if (!Object.hasOwn(ALIYUN_VIDEOS, topic)) throw new PlaybackError('未知科学视频。', 400, 'VIDEO_TOPIC_INVALID');
    const cached = cache.get(topic);
    if (cached && cached.expiresAt > now() + 60000) return cached;
    if (pending.has(topic)) return pending.get(topic);
    if (!client) {
      if (!env.ALIYUN_ACCESS_KEY_ID || !env.ALIYUN_ACCESS_KEY_SECRET) {
        throw new PlaybackError('阿里云视频尚未配置服务端授权，请先使用原有播放器。', 503, 'VOD_CREDENTIALS_MISSING');
      }
      const region = env.ALIYUN_VOD_REGION_ID || 'cn-shanghai';
      if (!/^[a-z]{2}-[a-z]+(?:-\d+)?$/.test(region)) throw new PlaybackError('阿里云区域配置不正确，请核对 ALIYUN_VOD_REGION_ID。', 503, 'VOD_REGION_INVALID');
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
      if (body?.videoBase?.status && body.videoBase.status !== 'Normal') {
        throw new PlaybackError('阿里云视频尚未处于可播放状态。', 502, 'VIDEO_NOT_READY');
      }
      if (!stream) throw new PlaybackError('未获取到未加密的 OSS MP4 视频地址，请核对视频输出格式。', 502, 'VIDEO_MP4_UNAVAILABLE');
      const url = new URL(stream.playURL);
      url.protocol = 'https:';
      const signedExpiry = Number(url.searchParams.get('Expires')) * 1000;
      const expiresAt = Math.min(started + 3600000, signedExpiry || Infinity);
      if (expiresAt <= now() + 60000) throw new PlaybackError('阿里云返回的视频地址有效期过短，请重试。', 502, 'VIDEO_URL_EXPIRES_TOO_SOON');
      const value = { url: url.href, expiresAt };
      cache.set(topic, value);
      return value;
    })();
    pending.set(topic, task);
    try { return await task; } finally { pending.delete(topic); }
  };
}

// Map provider codes to a fixed set of public diagnostics. Never expose raw SDK
// messages, request bodies, credentials, signed URLs or arbitrary error codes.
export function playbackDiagnostic(error) {
  if (error instanceof PlaybackError) return { status: error.status, code: error.code, error: error.message };
  const code = typeof error?.code === 'string' ? error.code : '';
  if (/SecurityToken|TokenExpired|InvalidToken/i.test(code)) return { code: 'VOD_STS_INVALID', error: '阿里云临时凭证无效或已过期，请核对 STS 配置。' };
  if (/InvalidAccessKeyId|AccessKeyIdNotExist|AccessKeyIdNotFound/i.test(code)) return { code: 'VOD_ACCESS_KEY_INVALID', error: '阿里云未识别此 AccessKey ID，请核对账号及访问凭证。' };
  if (/SignatureDoesNotMatch|InvalidSignature|SignatureNonce/i.test(code)) return { code: 'VOD_SIGNATURE_INVALID', error: '阿里云签名验证失败，请核对 AccessKey ID 和 Secret 是否配对。' };
  if (/Forbidden|AccessDenied|NoPermission|Unauthorized/i.test(code)) return { code: 'VOD_PERMISSION_DENIED', error: '阿里云拒绝访问，请核对 RAM 用户的 vod:GetPlayInfo 权限及账号状态。' };
  if (/Video.*Not.*(Exist|Found)|InvalidVideoId|InvalidVideo\.NotFound/i.test(code)) return { code: 'VOD_VIDEO_NOT_FOUND', error: '阿里云未找到此视频，请核对 VideoId、所属账号和点播区域。' };
  if (/TimeStamp|TimeTooSkewed/i.test(code)) return { code: 'VOD_CLOCK_ERROR', error: '阿里云请求时间校验失败。' };
  const networkCode = code || error?.cause?.code;
  if (['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'].includes(networkCode)) return { code: 'VOD_NETWORK_ERROR', error: '服务器连接阿里云失败，请稍后重试。' };
  return { code: 'VOD_UPSTREAM_ERROR', error: '暂时无法获取阿里云视频地址，请重试或使用原始视频。' };
}

export function installAliyunVod(app, resolve = createPlaybackResolver(), logger = console) {
  app.get('/api/video-playback', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const started = performance.now();
    try {
      const result = await resolve(req.query.topic);
      res.set('Server-Timing', `vod;dur=${(performance.now() - started).toFixed(1)}`);
      res.json(result);
    } catch (error) {
      // SDK errors can contain signed URLs/request details. Never log or return them.
      const diagnostic = playbackDiagnostic(error);
      const topic = Object.hasOwn(ALIYUN_VIDEOS, req.query.topic) ? req.query.topic : 'invalid';
      logger.warn('[aliyun-vod]', JSON.stringify({ topic, code: diagnostic.code }));
      res.set('Server-Timing', `vod;dur=${(performance.now() - started).toFixed(1)}`);
      res.status(diagnostic.status || 502).json({ error: diagnostic.error, code: diagnostic.code });
    }
  });
}
