# 小星科学探索

## 热身与正式活动

网站入口 `/` 是独立热身页：主试先示范提问，再让儿童自由聊天、练习按住说话、文字发送和语音重播。点击底部“正式开始”进入 `/activity` 的科学视频与正式实验流程。

热身对话存储在独立的会话记录中，不作为正式问答上下文。通过热身进入正式活动时会新建正式会话，浏览器中已有的正式记录会先以带时间戳的独立键备份，避免覆盖。

## 下载实验数据

从热身页点击“正式开始”后，热身记录会保存到当前正式会话。填写被试编号后，正式页的“下载数据”导出同一份 JSON：原有正式实验字段保留在顶层，`warmup` 包含热身聊天（区分主试/儿童）、起止时间、操作事件和错误。两部分关联同一被试编号，但 AI 对话上下文独立。刷新正式页会保留已关联的热身；更换被试不会将上一个孩子的热身带入新会话。直接进入正式页而没有热身记录时，`warmup` 为 `null`。导出的是文字及操作数据，不包含原始录音。

## 添加主题视频

将 MP4 视频放入 `public/videos/`，使用以下文件名，网页播放器会按当前科学主题自动切换：

- `戳不破的泡泡.mp4`
- `烟雾瀑布.mp4`

启动项目后，选择主题即可在左侧播放视频。视频播完后，右侧聊天会自动进入提问环节。手机和平板上视频区会显示在聊天区上方。

## 本地启动

```bash
npm install
npm start
```

然后打开 http://localhost:3000 。聊天和识别需要在 `.env` 中配置 `OPENAI_API_KEY`，并确保 OpenAI API 账户有可用额度。配音现支持豆包的“邻家女孩 2.0”：设置 `TTS_PROVIDER=doubao` 并填写 `DOUBAO_API_KEY`，示例见 `.env.example`。具体部署方式见 [DEPLOY.md](DEPLOY.md)。

macOS 本地服务会自动使用系统设置中的 HTTPS 代理。也可以通过 `OPENAI_PROXY_URL` 手动指定代理地址，或设为 `direct` 禁用代理；Render 等云端默认直连。修改网络设置后需要重启服务。

## 阿里云点播测试（不改变默认播放器）

服务端配置 `ALIYUN_ACCESS_KEY_ID`、`ALIYUN_ACCESS_KEY_SECRET` 和
`ALIYUN_VOD_REGION_ID=cn-shanghai`（请核对视频所在区域）。使用具有
`vod:GetPlayInfo` 权限的 RAM 用户；真实密钥只填写本机 `.env` 或 Render
Environment，不放到前端、Git 或聊天中。使用 STS 时还需填写
`ALIYUN_SECURITY_TOKEN`，并在到期前更新凭证。

部署后访问 `/?videoPlayer=aliyun`，此参数会保留到热身及正式活动的 iframe，
三个 condition 共用此视频实现。普通入口和 `?videoPlayer=polyv` 行为保持不变。
后端 `/api/video-playback?topic=bubble` / `smoke` 只接受两个固定主题，使用
官方服务端 SDK 的 GetPlayInfo 获取一小时有效的 HTTPS OSS MP4 地址；有效期
届满前一分钟停止复用缓存。浏览器直接从阿里云获取视频，不通过 Render 转发视频。
地址获取不包含家庭 ID、聊天正文或录音，也不写入研究聊天记录。

两个 VideoId 在 `aliyun-vod.js` 中配置：
- bubble：`c019c36dffa771f1a6e2e7e6f5680102`
- smoke：`70a9c96dffa771f18da0e7f6c5590102`

使用现有 HTML5 播放器及其原生事件，不新增前端播放器 SDK；保留原始 MP4 文件。
选题只加载视频，仍需参与者点击播放。地址获取或播放失败时可重播重试，
或点击“改用原始 MP4 视频”；长时间停留导致地址过期时重播会重新获取地址。
不自动播放下一个主题。视频须有未加密、可播放的 HTTPS MP4 输出，不能直接
使用私有加密流。OSS 源站播放会产生阿里云出网流量费用。

上线切换前需用三个测试家庭 ID，在国内不开 VPN 的真实手机、平板、电脑上验证：
首帧速度、暂停/继续、重播、主题切换、视频结束后讨论、TTS 避让，以及
Condition 3 两个视频完整观看后才允许结束。未配置服务端授权时测试入口会提示
失败并提供 MP4 回退，不能视作阿里云接入已验证。

官方接口说明：https://help.aliyun.com/zh/vod/developer-reference/api-vod-2017-03-21-getplayinfo
