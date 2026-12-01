# 忘年会 出欠管理（LIFF + Supabase）

自分と幹事の2人だけが、LINEログインで出欠を管理するためのスターターです。

## 構成

- Vite: スマホ向けWeb画面
- LINE LIFF: LINEアカウント認証
- Supabase Edge Function: IDトークン検証と管理者チェック
- Supabase Database: 参加者データ

## 重要なセキュリティ設計

- ブラウザから送られた表示名やユーザーIDを認証根拠にしません。
- LIFFのIDトークンをEdge FunctionからLINEの検証APIへ送ります。
- 検証済みIDトークンの `sub` が `ADMIN_LINE_USER_IDS` に含まれる場合だけ許可します。
- SupabaseのService Role KeyはEdge Functionの環境変数にのみ保存し、フロントエンドに含めません。
- データテーブルはRLSを有効にし、anon/authenticatedからの直接アクセスを拒否します。

## セットアップ概要

### 1. Supabase

1. Supabaseで新しいプロジェクトを作成
2. SQL Editorで `supabase/schema.sql` を実行
3. Edge Function `attendance` をデプロイ
4. Function Secretsに次を設定

```sh
supabase secrets set LINE_CHANNEL_ID=あなたのLINE_LOGIN_CHANNEL_ID
supabase secrets set ADMIN_LINE_USER_IDS=管理者1のLINEユーザーID,管理者2のLINEユーザーID
supabase secrets set SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
```

Edge Functionのデプロイ例:

```sh
supabase functions deploy attendance
```

### 2. LINE Developers

1. LINE DevelopersでProviderを作成
2. LINE Loginチャネルを作成
3. LIFFアプリを追加
4. Scopeで `openid` を有効化
5. LIFF Endpoint URLに公開したWebアプリのURLを設定
6. 発行されたLIFF IDを控える

LINE LoginチャネルIDはSupabase Function Secretの `LINE_CHANNEL_ID` に設定します。

### 3. 管理者LINEユーザーIDの登録

まず `ADMIN_LINE_USER_IDS` を空欄にしてFunctionをデプロイします。管理者2人がそれぞれLIFFアプリを開いてLINEログインすると、許可されていない旨と一緒に、その人自身の「管理者登録用LINEユーザーID」が画面に表示されます。そのIDを控え、2人分をカンマ区切りで `ADMIN_LINE_USER_IDS` に設定し直してFunction Secretsを更新・再デプロイします。

このIDは本人のLINEログイン後にサーバーがIDトークンを検証して返す値です。IDトークンそのものは公開チャットに貼らないでください。ログにトークンを残さないでください。

### 4. フロントエンド設定と公開

```sh
cp .env.example .env
```

`.env` にLIFF IDとSupabase Function URLを設定します。

```env
VITE_LIFF_ID=発行されたLIFF_ID
VITE_API_URL=https://YOUR_PROJECT_REF.supabase.co/functions/v1/attendance
```

### 5. GitHub Pagesで公開

1. GitHubで `bounenkai-attendance` という名前の新しいリポジトリを作成
2. このプロジェクト一式をリポジトリのルートにアップロードして `main` ブランチへコミット
3. `vite.config.js` の `base` が `/bounenkai-attendance/` になっていることを確認（リポジトリ名を変えた場合は同じ名前に変更）
4. GitHubリポジトリの Settings → Secrets and variables → Actions → Variables に次を登録
   - `VITE_LIFF_ID`: LINE Developersで発行されたLIFF ID
   - `VITE_API_URL`: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/attendance`
5. Settings → Pages → Build and deployment → Source で `GitHub Actions` を選択
6. Actionsタブで `Deploy to GitHub Pages` が成功するのを待つ
7. 公開URLは `https://あなたのGitHubユーザー名.github.io/bounenkai-attendance/`
8. この公開URLをLINE DevelopersのLIFF Endpoint URLに登録する

ローカル確認:

```sh
npm install
npm run dev
```

公開用ビルド:

```sh
npm run build
```

`dist` フォルダをHTTPS対応のホスティング先にデプロイします。GitHub Pages、Netlify、Cloudflare Pagesなどを利用できます。

## 画面機能

- 参加者の追加・削除
- 出欠（参加 / 不参加 / 保留 / 未回答）
- 備考の編集
- 出欠人数の自動集計
- 出欠区分による絞り込み

## 公開前に必ず行うこと

- 本番ドメインをLIFF Endpoint URLに登録
- LINE_CHANNEL_IDが正しいことを確認
- 管理者2人のLINEユーザーIDだけを許可リストに登録
- SupabaseのService Role Keyをフロントエンドに置かない
- HTTPSで公開
- 実際のLINEアカウント2つでログイン・権限テスト
