# -*- coding: utf-8 -*-
"""議員OS共通部品：LINE送信・Claude呼び出し"""
import os, requests
import anthropic

UA = {"User-Agent": "GiinOS/1.0 (takahama office; contact: SET_YOUR_EMAIL)"}

_CLIENT = None


def _refresh_identity_token():
    """GitHub Actions のID連携（2026-12-15 先生決定・案B）：GitHubの短命の通行証を取り直してファイルに書く。
    通行証は1回しか交換できず数分で切れるので、Claudeを呼ぶ前に毎回取り直す。
    ID連携の設定がないとき（手元など）や取れなかったときは何もせず、APIキーで動く。"""
    url = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL")
    tok = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN")
    path = os.environ.get("ANTHROPIC_IDENTITY_TOKEN_FILE")
    if not (url and tok and path and os.environ.get("ANTHROPIC_FEDERATION_RULE_ID")):
        return False
    try:
        r = requests.get(f"{url}&audience=https://api.anthropic.com",
                         headers={"Authorization": f"Bearer {tok}"}, timeout=30)
        value = r.json().get("value") if r.ok else None
    except Exception as e:
        print(f"ID連携の通行証を取れず（{type(e).__name__}）。APIキーで動きます")
        return False
    if not value:
        print(f"ID連携の通行証を取れず（{r.status_code}）。APIキーで動きます")
        return False
    with open(path, "w") as f:
        f.write(value)
    return True


def claude_client():
    """Claudeの呼び出し口を1つだけ作って使い回す。
    ID連携が使えるときはAPIキーを外す（キーが残っているとそちらが優先されるため）"""
    global _CLIENT
    federated = _refresh_identity_token()
    if _CLIENT is None:
        if federated:
            os.environ.pop("ANTHROPIC_API_KEY", None)
            print("Claude：ID連携で呼びます")
        else:
            for k in ("ANTHROPIC_FEDERATION_RULE_ID", "ANTHROPIC_ORGANIZATION_ID", "ANTHROPIC_IDENTITY_TOKEN_FILE"):
                os.environ.pop(k, None)
            print("Claude：APIキーで呼びます")
        _CLIENT = anthropic.Anthropic()
    return _CLIENT


def claude(prompt, use_web=False, pdf_bytes=None, max_tokens=3000):
    """Claude APIを1回呼び、テキストを返す"""
    client = claude_client()
    content = []
    if pdf_bytes:
        import base64
        content.append({"type": "document", "source": {"type": "base64",
            "media_type": "application/pdf",
            "data": base64.b64encode(pdf_bytes).decode()}})
    content.append({"type": "text", "text": prompt})
    kw = {}
    if use_web:
        kw["tools"] = [{"type": "web_search_20250305", "name": "web_search"}]
    msg = client.messages.create(model="claude-sonnet-4-6",
        max_tokens=max_tokens, messages=[{"role": "user", "content": content}], **kw)
    return "".join(b.text for b in msg.content if b.type == "text")

def line_push(text):
    """本人のLINEにだけ送る（プレビュー・レポート用）"""
    token = os.environ.get("LINE_CHANNEL_TOKEN")
    uid = os.environ.get("LINE_USER_ID")
    if not token or not uid:
        print(text); return
    for i in range(0, min(len(text), 14000), 4900):
        requests.post("https://api.line.me/v2/bot/message/push",
            headers={"Authorization": f"Bearer {token}"},
            json={"to": uid, "messages": [{"type": "text", "text": text[i:i+4900]}]})

def line_broadcast(messages):
    """全友だちへ一斉配信（承認後のみ使用）"""
    token = os.environ["LINE_CHANNEL_TOKEN"]
    r = requests.post("https://api.line.me/v2/bot/message/broadcast",
        headers={"Authorization": f"Bearer {token}"}, json={"messages": messages})
    print("broadcast:", r.status_code, r.text)
