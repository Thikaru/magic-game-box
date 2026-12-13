# ゲーム企画ガイド(制作前に必ず読む)

毎日のゲームは「規約を満たしている」だけでは不十分。**遊んだ人がもう1回押したくなるか**が品質のすべて。
このガイドは、ヒット作(売上・高評価・実況人気)から学んだ原則と、制作前に答えるべき問いをまとめたもの。

---

## 1. これまでの反省(2026-12 時点)

| 問題 | 具体例 | 何が悪いか |
|---|---|---|
| マス目・迷路・パズルに偏る | 141作中 約30作がパズル系、ログに「マス」が30回以上 | 作りやすさで選んでいる。遊ぶ側には「また似たやつ」に見える |
| 「ひとひねり」がルールの追加 | 12/14 あしあとたんてい:種族・入口番号・フェード・ふきだまりの4ルール | ひねりが**面白さ**ではなく**覚えること**を増やしている |
| 説明文が長い | 説明画面に7項目の箇条書き | 3秒で分からないゲームは、ほとんどの人が遊ぶ前に離脱する |
| 手ざわり(ジュース)が薄い | 正解しても「ピロン」と⭕だけ | 操作するたびの気持ちよさが無いと、ルールが良くても退屈 |
| 見た目が絵文字頼み | 絵文字を並べた盤面 | 統一感がなく、ゲームごとの個性が出ない |
| 難易度の確認がボット任せ | 「ボットでクリア可能」を確認して終わり | 「クリアできる」と「面白い」は別物 |

---

## 2. ヒット作から学ぶこと(データの裏付けつき)

「たくさん作られているジャンル」ではなく、**売れた・高評価・実況で広まった**作品から学ぶ。

| 作品 | 指標 | 面白さの核 | このサイトで使える学び |
|---|---|---|---|
| **Block Blast**(モバイル) | 2025年 世界で最もダウンロードされたゲーム(約3.5億DL) | テトリス風の「置いて消す」だけ。説明不要、短時間で区切れる | **ルールは1行で言えること**。知っている遊びを土台にする |
| **Wordle / Connections / Strands**(ブラウザ) | ブラウザで日次アクティブ最多クラス | 1日1問、全員同じ問題、結果をシェアできる | 「毎日1本」のこのサイトと相性抜群。**結果を絵文字でシェア**できる仕組み |
| **Balatro** | 1か月で100万本、2025年1月に500万本超。GDCA 年間最優秀ゲーム | ポーカー(誰でも知ってる)+ばかげた倍率。スコアが目の前で膨らむ | **知っている遊び+ぶっ飛んだ1つの変化**。数字が増える演出の快感 |
| **Vampire Survivors** | Steamで600万本以上(2023年時点)。配信者が拾って爆発 | 操作は移動だけ。攻撃は自動で、どんどん強くなる | **操作は最小、パワーアップは最大**。「あと1回」を生むニアミス |
| **8番出口** | 実況動画があふれネットミーム化 | 「異変があったら引き返す」1ルールだけ | **見ている人にも一瞬で分かる**。成功・失敗のリアクションが映える |
| **スイカゲーム** | 国内で社会現象、実況多数 | 落として合体。物理で予想外の連鎖が起きる | **偶然の連鎖**が「うわっ!」を生む。物理は失敗すら面白い |
| **Schedule I / R.E.P.O. / PEAK** | 2025年 Steam 最高評価・売上上位(R.E.P.O. は年央で1300万本超の報道) | 協力プレイ+物理のドタバタ | 1人用でも「物理でぐちゃぐちゃになる失敗が笑える」は取り入れられる |
| **Slay the Spire 2**(2026) | Steam で460万本超、同時接続50万超 | 毎回ちがう選択、ビルドを作る楽しさ | 短いランでも**選択→結果→次の選択**のリズムを作る |

### 共通する原則
1. **3秒で分かる**:ルールは1文。残りは遊びながら覚えさせる
2. **知っている土台+1つの大胆な変化**:ゼロから新ルールを作らない。ルールを足すより、既知の遊びを1点だけぶっ壊す
3. **操作した瞬間に気持ちいい**:音・揺れ・粒・数字のカウントアップ
4. **失敗が面白い/悔しい**:ニアミス、物理の事故、あと少しのスコア
5. **見ていて分かる**:スクショ1枚・動画5秒で何のゲームか伝わる(=シェアされる)

---

## 3. 制作前に答える問い(企画メモとして PR 本文に必ず書く)

1. **なぜこのゲームを作るのか?**
   「パズルが前日と被らないから」はNG。「◯◯の△△という気持ちよさを、スマホで1分で味わえるようにしたい」のように、**プレイヤーが感じる体験**で書く。
2. **参考にしたヒット作と、借りた要素は?**
   上の表や最新のランキングから1〜2作を挙げ、「何が面白いのか」「どこを借りるか」を書く。真似ること自体は悪くない。**面白さの核を理解して借りる**こと(名前・キャラ・見た目のコピーは禁止)。
3. **新規性は何か?**
   「ルールを1つ追加した」ではなく、**遊んだときの感覚がどう新しいか**を書く。
4. **足りないものは何で、なぜ付け加えたか?**
   ベースだけでは何が退屈か(例:単調、緊張感がない、上達が見えない)→ それを解決するために何を足したか。**足した要素ごとに理由を言えないものは削る**。
5. **3秒テスト**:タイトルと最初の画面だけで、何をすればいいか分かるか?
6. **「もう1回」の理由**:負けたとき「次はこうすれば」と思えるか? それとも理不尽か?

---

## 4. 品質チェックリスト(コーディング中)

- [ ] **説明画面は3行以内**。細かいルールは1ラウンド目で体験させる(チュートリアル的な最初のステージ)
- [ ] **毎操作に反応**:効果音+視覚(はねる・光る・揺れる・粒が飛ぶ)
- [ ] **スコアはカウントアップ表示**、コンボや倍率は大きく見せる
- [ ] **難易度カーブ**:最初の30秒はほぼ確実に成功 → 1分で手応え → 2〜3分で本気
- [ ] **ゲームオーバーから1タップ・1秒以内に再開**できる
- [ ] **結果のシェア**:スコアや結果を絵文字で表した文字列をコピーできるボタン(任意だが推奨)
- [ ] **見た目の統一**:絵文字を並べるだけでなく、Canvas/SVG で描いたキャラ・背景で作品ごとの色と雰囲気をそろえる
- [ ] **ボット確認+「人として」の確認**:ボットでクリアできるかに加え、最初の1分を想像して「退屈な時間」「分からない時間」がないか見直す

---

## 5. 避けること

- 2日以上つづけて「マス目の盤面をタップするパズル」にしない(ジャンル名が違っても中身がグリッドなら同じ)
- ルールを3つ以上重ねて新規性を出さない
- 説明しないと分からないギミック(色・番号・記号の対応表を覚えさせるなど)
- 「規約を満たしたからOK」で終わらせない

---

## 6. リサーチ手順(企画の前に毎回)

WebSearch が使える場合、制作前に次のどれか1〜2つを調べ、PR の企画メモに出典URLつきで書く。

- Steam の最高評価・売上ランキング(SteamDB / Steam 年間ベストセラー / Steam250)
- モバイルのダウンロード・売上ランキング(AppMagic・Appfigures・PocketGamer.biz の記事)
- 実況・配信で伸びているゲーム(Streams Charts、ファミ通・Game*Spark の話題作特集)
- ブラウザの日替わりパズル(NYT Games など)

調べるときは「**何本作られたか**」ではなく、**売上本数・レビュー評価・配信での人気**を見ること。

### 参考資料(2026-12 調査)
- [The most downloaded mobile games of 2025 — PocketGamer.biz](https://www.pocketgamer.biz/the-most-downloaded-mobile-games-of-2025)
- [Balatro Surpasses Five Million Sales — OpenCritic](https://opencritic.com/news/10689/balatro-surpasses-five-million-sales-milestone)
- [How Balatro became one of the most addictive roguelikes — Goomba Stomp](https://goombastomp.com/how-balatro-became-one-of-the-most-addictive-roguelikes/)
- [Vampire Survivors: gambling psychology — The Conversation](https://theconversation.com/vampire-survivors-how-developers-used-gambling-psychology-to-create-a-bafta-winning-game-203613)
- [How Vampire Survivors went from obscurity — VICE](https://www.vice.com/en/article/how-vampire-survivors-went-from-obscurity-to-27000-people-playing-at-once)
- [「8番出口」大流行 — 窓の杜](https://forest.watch.impress.co.jp/docs/serial/yajiuma/1554245.html)
- [『8番のりば』はなぜヒットした? — Game*Spark](https://www.gamespark.jp/article/2024/06/09/142145.html)
- [Best Browser Games of 2025 — dinogame.gg](https://dinogame.gg/blog/best-browser-games-2025/)
- [Highest-rated Steam games of 2025 — Tech4Gamers](https://tech4gamers.com/highest-rated-steam-games-2025/)
- [R.E.P.O. best-selling Steam game of 2025 — Insider Gaming](https://insider-gaming.com/repo-is-the-best-selling-steam-game-of-2025/)
- [Steam 2025 best sellers — TechSpot](https://www.techspot.com/news/110753-steam-2025-best-sellers-show-indie-games-competing.html)
- [Slay the Spire 2 top indie games — Tech4Gamers](https://tech4gamers.com/slay-the-spire-2-top-indie-games/)
- [Best-selling game of 2026 so far (Meccha Chameleon) — TweakTown](https://www.tweaktown.com/news/112488/this-6-indie-is-the-best-selling-game-of-2026-beating-major-aaa-releases/index.html)
