---
name: trees-pinyin-mnemonic-sentences
description: Generate and audit English phonetic mnemonic words and short, vivid, idiomatic sentences for Chinese characters, multi-character vocabulary, and English-to-Mandarin translation pairs (Strict & Easy editions) based on Mandarin pronunciation, Trees Pinyin, the user's A-Z phonetic dictionary, and book rules (真·双贴近). Use when the user asks to create, audit, or refine Trees Pinyin mnemonics, English-to-Chinese vocabulary cards, spreadsheet rows, memory hooks, sound-alike English words, or short story sentences.
---
# Trees Pinyin Mnemonic Sentences & Dual-Alignment Vocabulary Cards

Create and audit high-precision English phonetic mnemonic hooks and ultra-short, idiomatic sentences that bridge Mandarin pronunciation (Trees Pinyin) with exact meaning, strictly following "true dual-alignment" (真·双贴近).

## Non-Negotiable Top Priority (第一铁律：句子含义贴切排第一)

**Semantic fit and natural scene relevance ALWAYS come first—above clever phonetic tricks, above whole-word flexing, and above forced dual editions.**

Priority hierarchy:
1. **句子含义高度贴切、自然合逻辑（第一铁律）**: The English sentence itself must directly evoke the exact Chinese meaning and real-life scene at first glance. NEVER sacrifice semantic relevance for a sound-alike word—if a phonetic hook drags in an unrelated object, random person, or illogical twist (e.g., "tea" for an elevator, "singing" when urgently asking for help), reject it immediately and find a scene-native anchor.
2. **锚点词本身自带场景含义（【锚点自带词义 + 一音多词、随境择优】）**:
   - 尽量选用本身含义能直接关联目标汉字/词组或其场景的英文词。
   - 当同一读音有多个发音准确的候选词时，不搞一刀切，选与当前整句场景最契合的那个（每个音节常用候选控制在 3–5 个高频直觉词内，兼顾语义贴切与语音肌肉记忆）。
3. **读音准确（含整词奇袭与实用词根弹性）**: Match Mandarin pronunciation accurately via the A–Z dictionary while allowing approved high-recall pragmatic roots.
4. **极短紧凑、零间隔、去机械标签**: Keep sentences crisp (4–8 words), tightly adjacent, and free of mechanical prefix/trailing glosses.

## Mandatory Reference Resource

Before generating, auditing, or refining any mnemonics or sentences, **always consult `references/phonetic-dictionary-az.md`** (load via `skills:get_skill_resources`). It contains the user's compiled master reference from《Easy Mandarin Speaking》《Easy Mandarin Tones》and vocabulary audits:

1.  Core selection priorities & anti-pitfall rules
2.  Universal Trees Pinyin mapping formulas
3.  Multi-character whole-word homophone quick lookup table
4.  Complete A–Z phonetic dictionary of single-character & whole-word mappings
5.  Tone anchor quick lookup (`Easy Mandarin Tones`)
6.  154+ supplementary base syllables lookup table

## When to Use

  - The user provides English words (e.g., common 3,000 English words) and asks to create Trees Pinyin mnemonic sentences (Strict & Easy editions) for their 2–3 character Mandarin translations.
  - The user provides Chinese characters, vocabulary lists, or spreadsheet screenshots and asks to generate, audit, or fix Trees Pinyin phonetic mnemonics or core vocabulary cards.
  - The user wants to pair Trees Pinyin with English words/letter combinations that match both sound and meaning.
  - The user asks for story-based, fairy-tale, historical, or everyday scenario memory aids for Mandarin vocabulary.

## English-to-Mandarin Translation Mnemonics Workflow (重点工作流：英文单词 → 汉语译文助记句)

When creating mnemonics starting from common English words (which typically map to 2–3 Chinese characters):

1.  **Natural High-Frequency Translation First**: Choose the most natural, everyday Mandarin translation (usually 2–3 characters). If two translations are equally common, prefer the one whose syllables hit cleaner complete English words in the A–Z dictionary.
2.  **Semantic Fit First + Scene-Native Anchors (含义贴切第一 + 锚点自带场景含义)**:
      - Build the sentence around a realistic, immediately recognizable situation for the target phrase.
      - Prioritize **common, everyday standalone English words** whose pronunciation matches the Mandarin syllable AND whose own meaning belongs directly to the scene (e.g., `on _foo_(t)` 附近, `_do_(llar) _chu_(nks)` 打车, `_show_ _G_(PS) maps` 手机, `_Ch(arge) (l)ong_` + `(ra)_dian_(t)` 充电).
      - Avoid hollow interjections (`yow`), rare words, unrelated objects, or overusing generic `Ma` for `吗` when scene-fitting words (`_comma_`, `_mu_(ch)`, `_mo_(ney)`, `_ma_(ll)`) fit naturally.
      - Never force mismatched sounds (e.g., NO `g(ain)` for `jīn`, NO `co(ffee)` for `kǒu`, NO `do(es)` `/dʌz/` for `dú`).
3.  **Strict & Easy Dual Editions — Quality Over Forced Duplication (双版并存，宁缺毋滥)**:
      - **Strict**: Strictly obeys Trees Pinyin Basic Reference v2 & IPA (flat vs. retroflex, `-n` vs. `-ng`, voiced `(r)th`, `(O-lips)`).
      - **Easy**: General American whole-word-first, vivid, minimal splicing.
      - **Single-Sentence Rule**: Only add a separate Easy edition when a genuinely stronger whole-word or near-homophone shortcut exists AND stays semantically spot-on. If one sentence already nails scene meaning, whole words, and tight adjacency, keep it unified (`same_as_strict: true` / `同 Strict`) rather than padding a weaker second version.
4.  **Idiomatic, Label-Free Natural Sentences (地道自然 + 去标签化短句)**: Every sentence MUST read like natural, grammatically sound, logically plausible everyday English. Weave the meaning directly into the sentence instead of mechanically prefixing `"Meaning—..."` labels (e.g., `Double-bag those _dyes_ so nothing leaks!`, `My phone can _show_ _G_(PS) maps!`, `I _see yen_ in my _jean_(s).`). Never write awkward or illogical phrasing.
5.  **Ultra-Short Length & Zero-Gap Tight Adjacency (极短句长 + 锚点零间隔)**: Keep sentences crisp and short (ideally **4–8 words**, rarely exceeding 10 words), and keep character-mapped English anchors **immediately adjacent (zero gap)** or separated at most by a tiny function word so the Mandarin pronunciation snaps into focus in one breath. Never split one character's sound across 3 words (max 2-word blend per character).
6.  **Chat Display vs. JSON Markup Rule (聊天不吞括号规范)**: In chat responses and Markdown tables, NEVER use `[**...**]` (which Markdown parses as a link and swallows parenthesized letters). Always write `**...**` with unbolded parenthesized letters intact (e.g., `**ja**(r)`, `**shu**(t)`, `**ea**(sy)`). Convert to `[**...**]` / `html` / `plain` only when exporting JSON.
7.  **Deduplication**: When expanding common English vocabulary (e.g., Oxford 3000), exclude words already covered in the user's `vocab_2200.min.json` unless explicitly asked to revise them.

## Core Golden Rules (Strict Audit Checklist)

1.  **Strict Selection Priority (选词优先级 — 均须服从“含义贴切第一”)**
    
      - **【锚点自带词义 + 一音多词、随境择优】**：尽量选用本身含义能直接关联目标汉字/词组或其场景的英文词；当同一读音有多个发音准确的候选词时，不搞一刀切，选与当前整句场景最契合的那个（每个音节常用候选控制在 3–5 个高频直觉词内，兼顾语义贴切与语音肌肉记忆）。
      - **Tier 0 (Ultimate Choice — Single-Word Multi-Syllable "Whole-Word Strike" / 一词吃双音“整词奇袭”)**: Whenever a single everyday English word covers two or more Mandarin syllables AND directly matches the scene meaning, it wins immediately (e.g., `_detou_(r)` 地图, `_dyes_` 袋子, `_doze_(n)` 打折, `_eBay_` 一杯, `_you_ _mayo_` 有没有, `_comma_` 卡吗, `_large_` 垃圾, `_jeans_` 镜子, `_shoos_` 梳子).
      - **Tier 1 (First Choice — Single Whole Word)**: Prioritize a **single complete, everyday, high-frequency English word** whose pronunciation matches or is very close to the Mandarin syllable AND connects semantically to the meaning/scene (e.g., `_bay_` 备/杯, `_bee_` 比/鼻, `_saw_` 扫, `_town_` 躺, `_hole_` 厚, `_ran_` 软).
      - **Tier 2 (Second Choice — Minimal Slice of One Word)**: When no single whole word works, slice an exact syllable from a single high-frequency English word (e.g., `_don_'`(t) 东/懂/动, `_chan_(t)` 长/常/唱/偿, `(portfo)_lio_` 流, `_geo_`(physicist) 酒/久/九, `_jan_`(itor) 键/捡).
      - **Tier 3 (Last Resort — Two Complete Words Blended)**: Only when Tiers 0–2 fail, blend two complete English words tightly into one beat (e.g., `_do on_` 短, `_tea awe_` 跳, `_who a_`(re) 花/画/话, `_see an_` 线/羡).
      - **Semantic-Embedded Substrings & Cross-Word Phrases (词义自带型局部词/短语优先)**: Actively hunt for common English words or natural 2-word phrases whose **own meaning directly matches the Chinese character's meaning** while containing the exact phonetic cluster—even as a substring or across a word boundary (e.g., `(amphi)_bian_` for 边 "lives at the water's edge", `(hea)_d s_(traight)` for 直 "head straight", `(ma)_tcha_` for 茶).
      - **Avoid Forced Splicing & Rare Words**: Do NOT use obscure vocabulary, and do NOT stitch arbitrary fragments of two words when a natural whole word exists.

2.  **Ultra-Short, Idiomatic, Strong Semantic Alignment & No Trailing Glosses (句子要短 + 地道自然 + 含义贴切 + 句尾不附释义)**
    
      - Keep every mnemonic sentence as short, crisp, and memorable as possible.
      - Sentences MUST be idiomatic, natural, logically coherent English whose meaning directly connects to the Chinese word's meaning—zero forced, bizarre, or irrelevant filler.
      - **No Mechanical Prefix/Trailing Glosses (去机械标签与句尾释义)**: Weave the meaning naturally into the sentence itself; avoid mechanical `"Word—..."` prefixes when the sentence already conveys the meaning, and NEVER append redundant English meaning labels at the end (e.g., NO `— one!`, `— polite measure word!`).
      - Keep character-mapped English anchors tightly adjacent without inserting extra unrelated words in between.
      - Avoid irrelevant personal names in newly created sentences (classic book names are noted in the reference dictionary; prefer non-name alternatives for new sentences unless explicitly approved).
      - In chat responses (not inside spreadsheet cells), include a concise Chinese translation alongside each English mnemonic sentence.

3.  **Phonetic Accuracy & Pragmatic High-Recall Root Flexibility (读音要准 + 实用主义高辨识度词根弹性)**
    
      - **Approved High-Recall Pragmatic Roots (用户认可的高辨识度实用词根)**: When they lock in scene meaning cleanly and read smoothly, actively reuse these approved roots: `_you_` (有/右), `_your_` (要), `(ra)_dian_(t)` (电/店), `_do_(llar)` (打), `_lo_(bster)` / `_lo_(cks)` (辣), `_lu_(ggage)` (了); **太 (`tài`) 随境候选词根**：`_ti_(ght)`（预算太紧/太贵了）、`_t(oo) (h)igh_`（程度太高/太贵了）、`_t(oo) i_(cy)`（太冷了）、`_ti_(me)`（太晚了）、`_ti_(red)`（太累了）。
      - Every selected English word or letter cluster MUST genuinely match the Mandarin sound. Never be fooled by English spelling:
          - **Bans**: NEVER use silent-w `wrong` for 网/望; NEVER use `/dʒiˈɑː/` `geologist` or r-colored `George` for 酒/久/九; NEVER use `she` for 是/示; NEVER use r-colored `sir` for 色/词; NEVER use `run` for 人/认/热/然; NEVER use `won(der)` or `song` for `-ong`; NEVER use voiceless `th` words like `Earth` or `thing` for Mandarin `r-` (`(r)th`); NEVER use `_mer_(ely)` (`/ˈmɪərli/`) for `me` (`mer`); NEVER use `_mo_(de)` (`/moʊ/`) for `ma`; NEVER use `_ba_(by)` (`/beɪ/`) for `ba`; NEVER use `do(es)` (`/dʌz/`) for `dú`; NEVER use `co(ffee)` (`/kɔː/`) for `kǒu`; NEVER use `g(ain)` (`/g/`) for `jīn`.
      - **Trailing Stop / Nasal Trimming (`_chan_(t)` & `(De)_si_(gn)`)**:
          - **`chant` → `_chan_(t)` (必须括起尾音 `t`)**: Whenever using `chant` for `chang` (长/常/唱/场/偿/尝), NEVER underline the final `t`—always write **`_chan_(t)`** so the pronunciation matches `chang` without a hard `/t/` stop.
          - **`design` / `assign` → `(De)_si_(gn)` / `(As)_si_(gn)`**: Never underline `-gn` when mapping `zài`.
      - **`(y)j` Scope Rule (重要：例句中 `j` 开头单词前不用 `(y)`)**:
          - In **Trees Pinyin notation**, `(y)j` represents Mandarin Pinyin `j` (silently holding the `y` mouth/tongue posture before `j`, e.g., `(y)jeeah`, `(y)jeer2`, `(y)jing`).
          - In **English mnemonic sentences**, **NEVER add `(y)` before `j`-initial English words**—keep the English word intact (e.g., `_jar_`, `_jeer_`, `_jing_(le)`, `_jan_(itor)`, NOT `(y)_jar_`).
      - **`sh` + `i` Rule**: Except `_shi_(rt)`, avoid underlining `i` in `sh`-words (put `i` in parentheses or use non-`i` words like `(fi)_sh_`, `(wa)_sh_`, `(di)_sh_`, `(pu)_sh_`, `_sh_(iver)`).
      - **Retroflex Voiced `r` (`(r)th-` — 日 / 人 / 热 / 然 / 扔)**: Must use **voiced** `th` (`/ð/`), NEVER voiceless `/θ/` (`Earth`, `thing`): e.g. `日` = `(fa)_rth_(er)`, `人` = `(ca)_r(e) then_`, `热` = `(Summe)_r the_`, `然` = `(mo)_r(e) than_`, `扔` = `(fa)_r th(e) (fl)ung_`.
      - **Strict Retroflex `(r)ds / (r)ts / (r)s` vs. Flat `ds / ts / s`**: Never mix them. Words with `r` before `ds/ts` (`(bir)ds`, `(wor)ds`, `(ca)rds`) are retroflex `(r)ds`, NOT flat `ds`. Flat `ds` must use non-rhotic endings like `(han)ds`, `(foo)ds`, `(gui)des`, `(frien)ds`.
      - **Strict Nasal Endings (`-n` vs. `-ng`)**: Preserve `-ng` where required (`(al)ong`, `song`, `long`, `n... (r)ung`). Avoid words where `n` before `k/c` turns into `-ng` when `-n` is needed.
      - **Rounded Front Vowel `ü` (`ee(oo)`)**: Explicitly mark `(O-lips)` (avoid Unicode arrows like `→` that cause font boxes). Hold `ee` tongue position and round lips into `oo`.
      - **u-Glide `o` (`-ooer`)**: Preserve the rounded glide in a single beat (`g... were`, `l... wor`, `boo... er`, `doer`, `zooer`, `sure`).
      - **British Non-Rhotic `er / ar`**: Except for `er` (`uh-er4` 二/儿), weaken or drop trailing `-r`.

4.  **Every Character Anchored (No Lazy Skipping)**
    
      - For multi-character vocabulary, give EVERY character an independent phonetic + semantic English anchor (unless a single whole English word covers the entire Chinese word, like `_detou_(r)` for 地图, `_dyes_` for 袋子, `_large_` for 垃圾, or `_jeans_` for 镜子). Do NOT skip characters unless explicitly requested.

5.  **Strict Parentheses & Continuous Single-Character Underline Rules (括号与一字连划规范)**
    
      - **Continuous Single-Character Underline Rule (一字一条连续下划线)**: All words or letter clusters mapping to the **same single Chinese character** MUST be enclosed within ONE continuous `_..._` pair (so readers can count syllables at a glance):
          - Adjacent words/clusters without internal skipped letters: `(sigh)_tsee an_` (千), `(Le)_t's sing_` (请), `_who a_(re)` (花/画), `_see awe_(some)` (小/笑), `(gua)_rds on_` (站), `_do on_` (短), `_gee, an_` (见/间), `_see ye_(s)` (谢/写), `(i)_t's I_` (菜/财).
          - Internal skipped letters in parentheses stay **inside** the same continuous `_..._` pair (in print/Word layout, the underline runs continuously across the whole group while parenthesized letters render unbolded): `_Knee(l) in_` (您), `_g(o) wor_(ldwide)` (过), `_hoo(r)ay_` (会), `_ga(v)e_` (给), `(ca)_r(e) then_` (人), `_f(lowers) (al)ong_` (放), `(Sha)_r(e) th(at) won'_(t)` (容), `_g(ood) one_` (关), `_g(old) won'_(t)` (公/恭), `_wor(l)d_` (我的).
          - Never separate parts of the same Chinese character with an unrelated word in between (e.g., avoid `_Who_ knows _why_`; make them adjacent or pick a tighter anchor).
      - **Partial-Word Full Parentheses Rule (单词内部分字母划线加粗时，其余字母必须全部括号)**: Whenever `_..._` (or `**...**`) covers only a substring/letter cluster inside an English word, **EVERY other non-underlined letter in that same word MUST be enclosed in parentheses `(...)`**—including prefixes, suffixes, `-s`, `-ing`, `-wide`, etc.
          - Correct: `_chan_(t)`, `_wor_(king)`, `_yie_(lds)`, `_g(o) wor_(ldwide)`, `(big)_ger_`, `(hol)_der_(s)`, `(De)_si_(gning)`, `(Le)_t's sing_`.
          - Wrong: `_chant_`, `_wor_(k)ing`, `_yie_(ld)s`, `_wor_(ld)wide`, `big_ger_`, `hol_der_(s)`, `De_sign_ing`.
      - Complete underlined whole words (`_men_`, `_buy_`, `_shoe_`, `_way_`) need no parentheses.
      - Use `_..._` (underscore) for spreadsheet output or `**...**` (bold) for cards.
      - **Online File Safety**: Only edit online spreadsheets when explicitly asked by the user, and keep the user's original reference column intact unless explicitly instructed otherwise.

## Output Formats

### Mode 1: Spreadsheet Batch Audit & Refinement (Screenshots / Vocabulary Tables)

  - Output a Markdown table in original row order with 5 columns: `| 编号 | 词条 | 状态 | 英文助记短句 | 中文对照 |`
  - **状态 (Status)** must explicitly indicate consistency with the user's sheet: **同 M 栏**, **同 P 栏**, **微调**, **精修**, or **重写**.
  - Briefly summarize key fixes after the table.

### Mode 2: Vocabulary Card Generation & Auditing (Text Batches)

  - Quickly confirm how many passed cleanly, list flawed items with brief explanations, and end with a clean copy-pasteable code block (` ```text `):
    ``` text
    English Meaning（中文） — Trees Pinyin (tones)
    **Bold**ed mnemonic sentence!（中文画面对照！）
    ```

### Mode 3: Single-Character Story Mnemonics

  - Present: **Character & Meaning**, **Pronunciation** (Standard Pinyin & Trees Pinyin), **Sound-Alike Word**, **Mnemonic Sentence** (short, punchy, bolded phonetic letters, no trailing English gloss), and **Story Anchor** (brief one-line note).
