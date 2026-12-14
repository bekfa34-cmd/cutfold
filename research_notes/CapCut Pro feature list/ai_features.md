# CapCut AI Features (2025-2026): Free vs Pro, and Replicability

Research date: 2026-12-14. Tier legend used below: **F** = free (possibly with limits), **S** = Standard (mobile-only mid-tier), **P** = Pro, **C** = consumes AI credits, **?** = tier not confirmed by any source found. CapCut itself says in-app Pro/credit badges are the final authority and that availability varies by region, version and platform.

## Tier structure and how "free vs Pro" works in 2026

### Takeaway
CapCut now has Free / Standard (mobile, App Store only) / Pro ($19.99/mo) / Ultra ($79/mo, web) plus Teams; Pro unlocks the "full suite" of AI (auto captions, camera tracking, avatars, AI image/video) and AI generation is metered by monthly credits. Per-feature gating is poorly documented and sources conflict.

### Cited Findings
- Official: Standard = "primarily mobile", 100GB, basic AI tools named as AI effects, noise reduction, loudness adjustment. Pro = mobile + desktop + web, 1TB, premium templates, commercial assets, team templates/brand libraries, and "a full suite of advanced AI capabilities" incl. camera tracking, auto captions, AI avatars, AI-generated images and videos — [CapCut Help: Standard vs Pro](https://www.capcut.com/help/difference-between-standard-and-pro-subscription)
- Pro $19.99/mo (web and App Store); Standard $9.99/mo (App Store only); Ultra $79/mo with 8,645 credits; Pro 1,200 credits/mo (raised from 550 on 2026-03-25, storage 100GB to 1TB); free account got 100 credits; a short Seedance 1.0 Fast clip cost 5 credits; auto captions showed a Pro badge in a free-account test; free export default 720p/30, tester got 1080p/60 without a Pro badge — [BIGVU, checked 2026-11-03](https://bigvu.tv/blog/capcut-free-vs-pro-what-2026s-restructure-actually-gives-you/)
- App Store IAPs listed: $7.99, $9.99 Standard Monthly, $19.99 Pro Monthly, $89.99 Yearly; subscriber benefits include 4K60 no-watermark export, monthly AI credits, expanded cloud storage; App Store AI blurbs: auto-editing into highlight videos, moment detection, image generation, text/image-to-video. Release notes for v18.3 to v20.5 (Jun to Dec 2026, weekly) are all boilerplate ("Fixed some known issues...") so they reveal nothing about AI features — [App Store listing](https://apps.apple.com/us/app/capcut-photo-video-editor/id1500855883)
- Pro US reference $19.99/mo or $179.99/yr; free tier "available with limits" for auto captions and basic background removal; Pro-listed: speaker-aware captions, advanced background removal, auto reframe, vocal isolation, voice effects, camera tracking, text-to-video, avatars, voice cloning — [FluxNote, 2026-12-12 (third party, possibly biased)](https://fluxnote.io/guides/capcut-ai-features-free-vs-paid-2026)
- The 2025 pricing restructure moved auto captions, 4K export and watermark-free output behind paid tiers (caused user backlash) — [Descript (competitor)](https://www.descript.com/blog/article/capcut-captions-arent-free-anymore-heres-a-better-option); [Tecnoblog](https://tecnoblog.net/noticias/fim-de-uma-era-capcut-causa-revolta-ao-cobrar-por-legendas-automaticas/)
- Conflicting free quotas reported: "10 minutes of auto captions per video" and "5 uses/month" of background removal / AI auto-edit on free — [Flowith](https://flowith.io/blog/capcut-pricing-free-vs-pro-vs-team-paid-plan-worth-it); [CapCut Standard vs Pro resource](https://www.capcut.com/resource/capcut-standard-vs-pro)
- Credits: subscription credits last one subscription month, purchased credits two years; buying credits does not grant Pro; drafts with Pro materials stay editable after cancelling but need Pro to export — [Magic Hour, rechecked 2026-10](https://magichour.ai/blog/capcut-ai-features-the-tools-that-actually-save-creators-hours-every-week)
- Claim: credits only work on Desktop and Web; mobile has no credits section, so flagship generative features need desktop/web — [Pixflow](https://pixflow.net/blog/capcut-2026-update/); **contradicted** by the App Store listing advertising monthly AI credits, and by SlashGear describing credit-paid Video Translator in the mobile app — [SlashGear](https://www.slashgear.com/1603789/capcut-video-editing-tricks-guide/)
- On iPad, Standard/Pro features have been free (CapCut help page exists on this) — [CapCut Help: iPad](https://www.capcut.com/help/why-capcut-ipad-has-free-standard-pro-features)

### Inferences
- Practical gating rule: "classic" editor AI (cutout, reframe, noise reduction, beat marks) is free or Standard with quotas; anything transcript-based (captions) or generative (video/image/avatar/voice clone/translation dub) is Pro and/or credits.

### Gaps
- No official per-feature free/Pro table exists; most per-feature tier labels below are from third parties or unconfirmed.

## Captions, lyrics and translation

### Takeaway
Auto captions are CapCut's headline AI feature and are Pro-gated since 2025 (limited free access reported). Video translation (dub + lip sync) is credit-based.

### Cited Findings
- **Auto captions / Recognize subtitles** (P, limited F reported; web, desktop, mobile): speech-to-text draft of timed captions that the user proofreads; subtitle file export depends on version — [Magic Hour](https://magichour.ai/blog/capcut-ai-features-the-tools-that-actually-save-creators-hours-every-week); [CapCut Help](https://www.capcut.com/help/difference-between-standard-and-pro-subscription)
- **Speaker-aware captions** (P) — [FluxNote](https://fluxnote.io/guides/capcut-ai-features-free-vs-paid-2026)
- **Caption templates / Smart Auto Caption Generator** (?): animated, styled caption presets applied to generated captions — [CapCut Tools](https://capcut.com/tools)
- **Video to Text / Speech-to-text / Convert sound to text** (F per page title) — [CapCut Tools](https://capcut.com/tools); [CapCut AI tools](https://www.capcut.com/tools/ai-tools)
- **Video Translator** (C; mobile and desktop): translates spoken dialogue and dubs with lip sync or adds translated subtitles; mobile languages: English, Chinese, Japanese, Spanish, Indonesian, Portuguese — [SlashGear, 2026-07](https://www.slashgear.com/1603789/capcut-video-editing-tricks-guide/); [CapCut Pro PC](https://www.capcut.com/resource/capcut-pro-pc)
- Captions, speech-to-text and background removal run locally on GPU / Copilot+ NPU on PC — [Pixflow](https://pixflow.net/blog/capcut-2026-update/)

### Inferences
- **Replicable, high confidence.** Mac script: whisper.cpp / mlx-whisper (word timestamps) -> SRT/ASS -> ffmpeg `subtitles` burn-in with ASS styling (karaoke word highlight via `\k` tags). Browser: transformers.js Whisper (WebGPU) for short clips, canvas/WebCodecs or ffmpeg.wasm for burn-in. Speaker labels: pyannote diarization. Caption translation: an LLM or NLLB/Argos on the SRT. Lip-synced dubbing: TTS + LatentSync/Wav2Lip is possible but heavy and Mac-only.

### Gaps
- **Auto lyrics** (lyric recognition for songs): no 2025-2026 source found confirming its current name/tier. Whisper on a demucs-isolated vocal stem would replicate it.
- Exact free caption quota is unconfirmed (10 min/video per Flowith only).

## Background removal, cutout, masking, chroma

### Takeaway
One-tap person cutout exists on all platforms; free tier reportedly gets a basic/limited version, Pro the advanced one. Image background removal and object/people/text removal are web tools.

### Cited Findings
- **Auto removal (video)** (F basic / P advanced, conflicting): separates person from background, plus **Customized cutout** for manual brush fixes; best on simple backdrops; also used for background blur — [SlashGear](https://www.slashgear.com/1603789/capcut-video-editing-tricks-guide/); [Magic Hour](https://magichour.ai/blog/capcut-ai-features-the-tools-that-actually-save-creators-hours-every-week); [FluxNote](https://fluxnote.io/guides/capcut-ai-features-free-vs-paid-2026); Filmora table says not free — [Filmora](https://filmora.wondershare.com/answers/is-capcut-worth-using-after-latest-paywall-update.html)
- **Remove background from image / Transparent background / Face cutout / People remover / Text remover / AI inpainting** (?; web) — [CapCut Tools](https://capcut.com/tools)
- **Mask Video Online** (?): masking effects — [CapCut Tools](https://capcut.com/tools)
- Nano Banana 3 integration: image editing with transparent backgrounds and layered SVGs — [CapCut Tools](https://capcut.com/tools)

### Inferences
- **Replicable.** Browser: MediaPipe Selfie Segmentation / Image Segmenter in real time (WebGL), or transformers.js RMBG/BiRefNet for images. Mac: rembg / BiRefNet for images, RobustVideoMatting or SAM 2 (click-to-track = "smart mask") for video, export ProRes 4444 / WebM alpha via ffmpeg. Chroma key is not AI: ffmpeg `chromakey`/`colorkey` or a WebGL shader. Object/text removal: LaMa inpainting (image) or ProPainter (video, slow).

### Gaps
- No source confirmed a distinct "smart masking" AI feature name or tier in 2026; chroma key tier not found (historically free).

## Enhance: upscale, audio cleanup, relight, retouch, motion, reframe, tracking

### Takeaway
CapCut has a full enhance stack; noise reduction is explicitly Standard; camera tracking, auto reframe, vocal isolation are listed as Pro by third parties; most others have no confirmed tier.

### Cited Findings
- **Reduce noise / Background noise remover** (S, so P too) — [CapCut Help](https://www.capcut.com/help/difference-between-standard-and-pro-subscription); [CapCut Pro PC](https://www.capcut.com/resource/capcut-pro-pc)
- **Normalize loudness** (S): balances volume — same sources
- **Enhance voice / Voice Enhancer** (? Pro per third parties): adjusts vocal frequencies and tone, removes noise — [CapCut Pro PC](https://www.capcut.com/resource/capcut-pro-pc); [CapCut Tools](https://capcut.com/tools)
- **Isolate Voice / Separate audio / Vocal remover** (P per FluxNote): splits vocals, music and background into tracks; vocal remover noted as desktop — [SlashGear](https://www.slashgear.com/1603789/capcut-video-editing-tricks-guide/); [CapCut Pro PC](https://www.capcut.com/resource/capcut-pro-pc); [FluxNote](https://fluxnote.io/guides/capcut-ai-features-free-vs-paid-2026)
- **AI Voice filters / voice effects / voice changer** (P per FluxNote): pitch and character effects — [CapCut Tools](https://capcut.com/tools); [FluxNote](https://fluxnote.io/guides/capcut-ai-features-free-vs-paid-2026)
- **AI Video Upscaler / Video enhancer / Image enhancer / HD Upscale / Image Upscaler** (?) — [CapCut auto reframe page links](https://www.capcut.com/tools/auto-reframe); [CapCut Tools](https://capcut.com/tools)
- **AI color correction** (F per page title) and **Auto Adjust / Color Match** (paid per Pixflow) — [CapCut AI tools](https://www.capcut.com/tools/ai-tools); [Pixflow](https://pixflow.net/blog/capcut-2026-update/)
- **Retouch / AI retouch / body retouch** (listed as Pro on CapCut's Pro PC page): skin smoothing, facial detail enhancement — [CapCut Pro PC](https://www.capcut.com/resource/capcut-pro-pc)
- **Relight** (?; desktop): changes lighting on clips — mentioned in search results only (e.g. [Social Media Today](https://www.socialmediatoday.com/news/capcut-new-features-short-form-video-editing/703177/))
- **Auto reframe** (P per FluxNote; CapCut page says "try it for free" in the online editor; region-limited): pick an aspect ratio, set stabilization and camera speed, AI keeps the subject in frame — [CapCut Auto Reframe](https://www.capcut.com/tools/auto-reframe); [FluxNote](https://fluxnote.io/guides/capcut-ai-features-free-vs-paid-2026)
- **Camera tracking** (P, official): pick face/body/hands/subject; CapCut keyframes the crop with rotation, fit-to-canvas, keep-face-size options — [CapCut Help](https://www.capcut.com/help/difference-between-standard-and-pro-subscription); [SlashGear](https://www.slashgear.com/1603789/capcut-video-editing-tricks-guide/)
- **AI Movement Tracking** (?): motion-based zoom/shake effects — [CapCut AI tools](https://www.capcut.com/tools/ai-tools)
- **Video stabilization** — [CapCut auto reframe page links](https://www.capcut.com/tools/auto-reframe)
- **Style effects / AI effects** (S for "AI effects"): 50+ styles incl. **Auto Velocity** (beat-synced speed ramps) and AI filters; may upload clip to ByteDance servers — [SlashGear](https://www.slashgear.com/1603789/capcut-video-editing-tricks-guide/); [CapCut Help](https://www.capcut.com/help/difference-between-standard-and-pro-subscription)
- **Outpainting** (expand image/video into larger scene) — [CapCut AI tools](https://www.capcut.com/tools/ai-tools)

### Inferences
- **Easy (Mac script):** noise reduction (ffmpeg `afftdn`/`arnndn`, or DeepFilterNet), loudness (`loudnorm`), vocal isolation (demucs / Apple's built-in Voice Isolation is not scriptable), voice effects (`rubberband`, `asetrate`), stabilization (`vidstab`), motion blur (`tblend`/`minterpolate` or frame blending), color correction (`eq`, LUTs via `lut3d`).
- **Moderate:** upscaling (Real-ESRGAN ncnn-vulkan runs on Apple Silicon; slow on video), auto reframe/camera tracking (MediaPipe/YOLO face/person detection per frame -> smoothed crop path -> ffmpeg `crop` with sendcmd; also feasible in-browser with MediaPipe + canvas), retouch (MediaPipe face mesh + bilateral blur mask; GFPGAN for face restore).
- **Hard / low value:** relight (IC-Light is image-only, heavy), outpainting video, generative interactive edit.
- Browser: Web Audio + RNNoise WASM handles noise reduction live; upscaling in browser is impractical beyond images.

### Gaps
- Tier for upscaler, enhance quality, relight, motion blur, retouch on mobile not found. No 2025-2026 source confirmed "motion blur" as an AI feature (it is an effect).

## Generation: scripts, voices, avatars, music, auto-edit

### Takeaway
Generation is credit-metered and mostly Pro; CapCut hosts many third-party models (Seedance, Veo, Kling, Sora 2, Hailuo, Vidu, PixVerse, Nano Banana, GPT Image) alongside its own auto-edit tools (AutoCut, Long video to shorts, Auto Beats, templates).

### Cited Findings
- **AI video maker / Script to video** (?; C): assembles scenes, narration, music and captions from a prompt/script into a first edit — [CapCut Pro PC](https://www.capcut.com/resource/capcut-pro-pc); [Magic Hour](https://magichour.ai/blog/capcut-ai-features-the-tools-that-actually-save-creators-hours-every-week)
- **AI video (text/image-to-video)** (P + C): models listed include Seedance 2.0 (15s clips, synced audio, Apr 2026), Seedance 2.5 (30s, up to 50 references, region/timestamp edits, Jul 2026), Veo 3/3.1/4, Sora 2, Kling 3.0, Hailuo, Vidu, Dream Machine, HappyWan, PixVerse; Veo 3 8s about 416 credits (PCMag via Pixflow); Seedance 2.5 "from $0.12/sec" — [CapCut Newsroom Seedance 2](https://www.capcut.com/newsroom/dreamina-seedance-2); [Seedance 2.5 post](https://www.capcut.com/newsroom/giving-creators-more-control-with-dreamina-seedance-2-5-and-dola-seedream-5-0-pro); [CapCut Tools](https://capcut.com/tools); [Pixflow](https://pixflow.net/blog/capcut-2026-update/); [BIGVU](https://bigvu.tv/blog/capcut-free-vs-pro-what-2026s-restructure-actually-gives-you/)
- **AI image generator / AI sticker / AI logo / AI art** (P + C): Seedream 4.5 / 5.0 Pro, Nano Banana 2/Pro/3, GPT Image 2 in Design Studio — [CapCut Tools](https://capcut.com/tools); [Pixflow](https://pixflow.net/blog/capcut-2026-update/)
- **Text to speech** (basic free per third party, premium voices may be Pro): type script, pick voice, generates separate audio layer; 200+ or 350+ voices (CapCut pages disagree) — [SlashGear](https://www.slashgear.com/1603789/capcut-video-editing-tricks-guide/); [Camb.ai](https://www.camb.ai/es/blog-post/add-text-to-speech-capcut-pro-tools)
- **Custom voice / voice clone** (P per FluxNote): record one or two prompted sentences, CapCut builds a voice model (web: AI voice > My voices > Create) — [SlashGear](https://www.slashgear.com/1603789/capcut-video-editing-tricks-guide/); [CapCut resource](https://www.capcut.com/resource/can-capcut-clone-my-voice-how-to-make-a-custom-voice)
- **AI avatars / AI character narrator** (P official): stock avatar reads a text element with gestures and lip sync; custom avatar from own footage $29/month each — [CapCut Help](https://www.capcut.com/help/difference-between-standard-and-pro-subscription); [SlashGear](https://www.slashgear.com/1603789/capcut-video-editing-tricks-guide/)
- **AI Song Maker / AI music** (F per page title; P per CapCut Pro marketing): songs with vocals and lyrics — [CapCut AI tools](https://www.capcut.com/tools/ai-tools)
- **AI Writer / Ad scripts generator** (F per title): scripts for videos/ads — [CapCut AI tools](https://www.capcut.com/tools/ai-tools)
- **AutoCut** (?; mobile + desktop): select clips, optionally type instructions, AI picks highlights and cuts a music-synced montage; free said to be 5 uses/month — [SlashGear](https://www.slashgear.com/1603789/capcut-video-editing-tricks-guide/); [CapCut Standard vs Pro resource](https://www.capcut.com/resource/capcut-standard-vs-pro)
- **Long video to shorts** (?; desktop + web): drop in a long video, AI finds highlights and returns short clips — [CapCut AI shorts maker](https://capcut.com/resource/ai-shorts-maker); [CapCut AI clip generator](https://capcut.com/create/free-online-ai-clip-generator)
- **Auto Beats / beat sync** (historically free): places beat markers on the audio timeline for cuts — [App Store story](https://apps.apple.com/qa/ipad/story/id1705686145)
- **One-click / personalized templates**: auto-sync clips, music, transitions; 2026 templates adapt to content volume and style — [Pixflow](https://pixflow.net/blog/capcut-2026-update/); [CapCut World LA](https://www.capcut.com/newsroom/capcut-world-la)

### Inferences
- **Replicable:** TTS (Kokoro / Piper locally on Mac; browser via Kokoro-js or Web Speech API), voice clone (F5-TTS / XTTS-v2 on Mac, consent required), beat sync (librosa/aubio beat tracking -> cut points; Web Audio onset detection in browser), long video to shorts (Whisper transcript -> LLM picks segments -> ffmpeg cut + reframe + captions; this is the highest-value replicable pipeline), AutoCut (scene detect via PySceneDetect + beat grid), script-to-video (LLM script -> TTS -> stock/own footage -> captions, all ffmpeg).
- **Not worth replicating:** text/image-to-video and image generation (use an API), lip-sync avatars (SadTalker/LivePortrait possible but poor quality vs cost), AI music (MusicGen runs on Mac but quality and length limited).

### Gaps
- Tier of Long video to shorts, AutoCut and Script to video in 2026 not confirmed.

## New 2025-2026 AI additions

### Takeaway
2026 shifted CapCut toward agentic/prompt editing (EditPilot, ChatGPT plugin, AI Lab), multi-model generation hubs (Video Studio, Design Studio 2.0) and region-based "interactive edit".

### Cited Findings
- **EditPilot** (desktop): describe timeline edits in natural language, e.g. recolor one object in a shot — [CapCut World LA, 2026-10-27](https://www.capcut.com/newsroom/capcut-world-la); Pixflow adds that it trims, removes filler words and pauses, reorders scenes, adds transitions, makes alternate versions (PC only) — [Pixflow](https://pixflow.net/blog/capcut-2026-update/)
- **Generative & Interactive Edit**: select an area in the preview and refine it instead of reshooting — [CapCut World LA](https://www.capcut.com/newsroom/capcut-world-la)
- **Web editor upgrade**: AI image/video/audio generation, AI asset workflow, Interactive Edit, **AI Extend**, **Intelligent Audio** — same source
- **AI Lab** (mobile): conversational space turning photos/clips into vlogs or recaps, then into the multi-track editor — same source
- **CapCut plugin for ChatGPT** and **agentic creation** pilot (desktop/web/mobile, "coming months") — same source
- **AI transparency tool** (web pilot) to check if a file was made with CapCut/Dreamina/Pippit/Hypic AI — same source
- **Design Studio 2.0** (web, May 2026): infinite canvas + AI design agent, pencil prompting; Aug 2026 **Skills** (one-click reusable workflows) and Seedream 5.0 Pro — [AlternativeTo](https://alternativeto.net/news/2026/5/capcut-unveils-design-studio-2-0-with-infinite-canvas-ai-design-agent-and-pencil-prompting/); [Technology Magazine](https://technologymagazine.com/globenewswire/3345553)
- **Director Mode** (Video Studio, desktop/web): AI short dramas with character, scene, prop management and continuity — [Pixflow](https://pixflow.net/blog/capcut-2026-update/) (not confirmed on CapCut pages)
- **Skill Market** (agent-skill workflows for storyboards, characters, AI video) — [CapCut Tools](https://capcut.com/tools)

### Inferences
- EditPilot-style prompt editing is the most interesting thing to copy for a personal app: Whisper transcript + LLM that outputs an edit decision list (JSON of keep/cut ranges, filler removal) rendered by ffmpeg. Region-based generative edits are not feasible locally.

### Gaps
- No CapCut changelog; App Store release notes are boilerplate, so exact mobile rollout dates of 2025 features are unknown. 2025-specific additions (vs 2026) were poorly covered by sources found.
