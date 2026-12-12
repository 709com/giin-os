# 議員OS（giin-os）作業メモ

文京区議会議員・たかはまなおき（「先生」）の事務作業を自動化するリポジトリ。全体像と使い方は `README.md`。
返事・報告は日本語。先生はコードをほとんど読めないので、専門用語は噛み砕いて書く。
設定の変更・ワークフローの有効化・対外投稿は、内容とリスクを示して先生の「OK」を得てから。ファイルは削除しない（移動のみ）。
候補シートの行について先生に聞くときは、必ずその行へのリンクを貼る（2026年12月12日 先生の指示）。形式：https://docs.google.com/spreadsheets/d/1pJ8DPLDQURC9IzrwyPWmKYsV58tmx4TGJwUo_v34qBo/edit#gid=0&range=A行番号

## 装置の一覧

| 装置 | 入口 | 説明 |
|---|---|---|
| 朝の巡回（庁議・委員会速報） | `.github/workflows/01_asa-junkai.yml` → `automation/monitor.py` | 新着を検知して記事案とLINE通知。2026年10月27日に定期実行を止め、手動のみ |
| LINE週刊コラム・配信 | `02_line-shitagaki.yml` / `03_shonin-haishin.yml` | 木曜の下書き→承認ボタンで一斉配信 |
| 選挙アナリスト・財源ハンター | `04_*.yml` / `05_*.yml` | 月次レポート |
| 質問パイプライン | `.claude/agents/` | 資料分析→他自治体調査→質問案→広報 |
| **文京区まとめ（会派X @bunkyo_matome）** | `06_bunkyo-matome.yml` / `07_matome-getsuji.yml` → `automation/matome/` | 区の新着と議会の日程・資料をXに自動投稿。台帳はスプレッドシート「文京区まとめ 投稿台帳」。設定シートの「試運転」がオンの間は投稿しない。詳細は `matome/README.md` |

## 鍵（GitHub Secrets）

`ANTHROPIC_API_KEY`, `LINE_CHANNEL_TOKEN`, `LINE_USER_ID`（既存）。文京区まとめ用に `GSHEETS_SA_JSON`, `X_CLIENT_ID`, `X_CLIENT_SECRET`, `X_REFRESH_TOKEN`, `GH_SECRETS_PAT`（任意で `GDRIVE_FOLDER_ID`、OAuth 1.0a を使うなら `X_API_KEY` ほか）。
鍵はチャット・スプレッドシート・コード・コミットに書かない。

## リポジトリの分け方（2026年12月5日 先生が決定）

新しいものを置く先は、上から順に当てはめて決める。

1. 公開してはいけないもの（選挙関係・個人情報・APIキーを持つ自動化）は非公開リポジトリへ。自動化は giin-os、将来の選挙運動用アプリは専用の非公開リポジトリ。
2. 独自ドメイン・独自ブランドを持つものは専用リポジトリ（bunkyo-kentei、bunkyo-senkyo-navi）。
3. 新しく始めるもので迷ったら jikken（旧 PWA、改名予定）。育ったら1・2・4のどれかへ移す。
4. 公開が決まったもので迷ったら bunkyo-kosodate-net のサブドメインとして入れる。

データの出どころが違うだけでは分けない。公開リポジトリに選挙関係の資料や個人宅の住所は入れない。
参考：bunkyo-databoard・bunkyo_crawler・bunkyo-sns は先生がアーカイブ済み。

## 作業を終えるたびの現状報告（2026年11月10日 先生の指示）

作業を1つ終えるたびに、次の5項目で短く日本語の現状報告を出す。
案件名／状態（進行中・判断待ち・保留・完了のどれか）／ここまでにできたこと（3行以内）／次の一手（先生がやること・Claudeがやることを分ける）／先生の返事を待っている質問。

同じ内容を、Googleスプレッドシート「判断待ち台帳」（ID: 1yCHauTuWMPNjUCvjiey5w_ZKXsOn86M6KQ3yMvskVkk）の「案件一覧」タブの該当行の「状態」「次の一手」「最終更新」「メモ」に書く（このリポジトリの「文京区まとめ」は「文京区まとめ自動投稿（会派X @bunkyo_matome）」の行）。行がなければ最終行の下に足す。書き込めない場合はリポジトリ直下の STATUS.md に書く。行の削除や並べ替えはしない。
