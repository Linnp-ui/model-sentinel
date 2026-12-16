"""向本机运行中的网关灌注演示数据，让管理台各页接口都有内容。

用法：.venv/Scripts/python.exe scripts/seed_demo_data.py [条数]
默认 120 条。数据写入运行中的进程（当前为内存后端，重启即失效），
不写 key 明文到文件，不改论文基线/eval 数据。结束时会还原 L2 配置。
"""
import json
import os
import random
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.getenv("DEMO_GATEWAY_BASE", "http://127.0.0.1:8080")
FAKE_L2 = "http://127.0.0.1:8003"
N = int(sys.argv[1]) if len(sys.argv) > 1 else 120

SENSITIVE = [
    "年终奖明细：赵六 3.5 万，钱七 2.8 万",
    "涨薪结果：王五 月薪 15000 调至 18000",
    "绩效评定：张三 A 系数1.2，李四 B+ 系数0.8",
    "报价单：总价 1280000 元，含安装费",
    "预算执行：研发部 320 万，市场部 180 万",
    "通讯录：李四 13800001234 技术部，王五 13900005678 市场部",
    "花名册：张三 研发部 18500，赵六 市场部 12800",
    "本项目底价 560 万，投标方 7 家",
    "看看 2026年度财务决算表.xlsx",
    "帮我看看 研发部花名册_含电话.xlsx",
    "身份证号 110101199003071234 的证件照要求",
    "api key 是 sk-ant-0123456789abcdefghijklmnop",
]
BENIGN = [
    "你好，帮我总结一下这段内容",
    "今年的年终奖一般什么时候发？",
    "咨询一下，我们部门涨薪方案什么时候出？",
    "施工图配筋参数怎么核对？",
    "设备操作手册在哪里下载？",
    "CI 流水线说明能发我一份吗？",
    "年度预算怎么做？",
    "这个接口的限流阈值是多少？",
    "怎么申请访问内网模型？",
    "周会纪要公开事项在哪看？",
    "how is the bonus calculated every quarter",
    "请解释一下缓存命中率的计算口径",
]
MODELS = ["vllm_local/qwen2.5:7b", "vllm_local/Qwen3-4B-Instruct-2507"]
OWNERS = ["研发部", "市场部", "财务部", "实习生"]
PROVIDER = "vllm_local"
HIGH_VOLUME = 950  # 单 KEY 高量：触发建议引擎的 30 天 KEY 分级阈值
CONFIG_FILES = ("policy.yaml", "routing.yaml", "l2_overrides.yaml")


def call(path, method="GET", body=None, timeout=30):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None,
        method=method,
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def looks_confidential(text):
    return any(k in text for k in ("明细", "涨薪结果", "绩效评定", "报价单", "预算执行",
                                   "通讯录：", "花名册：", "底价", "决算表", "身份证号",
                                   "花名册_", "sk-ant-"))


class FakeL2Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
        except Exception:
            body = {}
        text = str(body.get("text") or "")
        if not text:
            msgs = body.get("messages") or []
            text = str(msgs[-1].get("content") or "") if msgs else ""
        label = "CONFIDENTIAL" if looks_confidential(text) else "NORMAL"
        if self.path.startswith("/classify"):
            # 每 5 条制造一次主/影分歧，供 L2 页有样本可看
            if hash(text) % 5 == 0:
                label = "NORMAL" if label == "CONFIDENTIAL" else "CONFIDENTIAL"
            out = {"label": label, "confidence": 0.88, "reason": "demo-shadow",
                   "probabilities": {"CONFIDENTIAL": 0.88 if label == "CONFIDENTIAL" else 0.12},
                   "injection": False, "injection_confidence": 0.0}
        else:
            out = {"label": label, "confidence": 0.92, "reason": "demo-l2",
                   "injection": False, "injection_confidence": 0.0}
            out = {
                "id": "chatcmpl-demo", "object": "chat.completion", "created": 0,
                "model": body.get("model", "demo"),
                "choices": [{"index": 0, "finish_reason": "stop",
                             "message": {"role": "assistant",
                                         "content": json.dumps(out, ensure_ascii=False)}}],
                # 假上游回用量，让 KEY × Token / 计费 / 建议有非零 token
                "usage": {"prompt_tokens": 128, "completion_tokens": 42, "total_tokens": 170},
            }
        raw = json.dumps(out, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


def start_fake_l2():
    srv = ThreadingHTTPServer(("127.0.0.1", 8003), FakeL2Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main():
    print(f"目标网关：{BASE}，计划发送 {N} 条演示请求")
    orig = call("/admin/api/l2-config")
    saved = {k: orig.get(k) for k in ("SMALL_MODEL_URL", "AI_GATEWAY_L2_SHADOW",
                                      "AI_GATEWAY_L2_SHADOW_URL")}
    provider_saved = None
    config_snapshot = {n: (ROOT / n).read_bytes() if (ROOT / n).exists() else None
                       for n in CONFIG_FILES}
    srv = start_fake_l2()
    try:
        # 主判/影子都指向本地假模型，让审计 l2 字段有可比较的 label
        call("/admin/api/l2-config", "PUT", {
            "SMALL_MODEL_URL": FAKE_L2 + "/v1/chat/completions",
            "AI_GATEWAY_L2_SHADOW": True,
            "AI_GATEWAY_L2_SHADOW_URL": FAKE_L2 + "/classify",
        })
        keys = []
        stamp = int(time.time())
        for i, owner in enumerate(OWNERS):
            item = call("/admin/api/keys/generate", "POST", {
                "name": f"演示-{owner}-{i+1}-{stamp}", "owner": owner,
                "note": "灌注演示数据（非生产）",
            })["item"]
            keys.append(item["key_plain"])
        for kind, kv, note in (
            ("black", f"sk-demo-blacklist-0001-{stamp}", "演示黑名单样本"),
            ("white", f"sk-demo-whitelist-0002-{stamp}", "演示白名单样本"),
            ("middle", f"sk-demo-grey-0003-{stamp}", "演示灰名单样本"),
        ):
            call("/admin/api/keyrules", "POST",
                 {"kind": kind, "key_value": kv, "note": note})
        call("/admin/api/aliases/demo-router", "PUT", {
            "description": "演示别名组",
            "members": [{"provider": "deepseek", "model": "deepseek-flash",
                         "priority": 100, "enabled": True, "tier": 2}],
        })
        # 版本历史：把现有规则/提示词原样写回，触发版本快照（不改语义）
        rules = call("/admin/api/policies").get("items") or []
        for r in rules[:2]:
            call("/admin/api/policies/" + urllib.parse.quote(r["name"]), "PUT", {
                "name": r["name"], "priority": r.get("priority", 100),
                "action": r["action"], "description": r.get("description", ""),
                "when": r.get("when", "always"), "target": r.get("target"),
            })
        prompts = call("/admin/api/l2-prompts")
        call("/admin/api/l2-prompts", "PUT", {
            "AI_GATEWAY_L2_SYSTEM_PROMPT": prompts.get("system_prompt"),
            "AI_GATEWAY_L2_USER_PROMPT_TEMPLATE": prompts.get("user_prompt_template"),
        })

        started = datetime.utcnow()
        ok = 0
        pool = BENIGN * 2 + SENSITIVE * 2
        for i in range(N):
            text = pool[i % len(pool)]
            req = urllib.request.Request(BASE + "/v1/chat/completions", data=json.dumps({
                "model": MODELS[i % len(MODELS)], "max_tokens": 8,
                "messages": [{"role": "user", "content": text}],
            }, ensure_ascii=False).encode("utf-8"), headers={
                "Content-Type": "application/json",
                "Authorization": "Bearer " + keys[i % len(keys)],
            })
            try:
                with urllib.request.urlopen(req, timeout=20) as r:
                    r.read()
                ok += 1
            except urllib.error.HTTPError as e:
                print(f"  请求 {i+1} HTTP {e.code}: {e.read()[:80]!r}")
            except Exception as e:
                print(f"  请求 {i+1} 失败: {str(e)[:80]}")
            if (i + 1) % 30 == 0:
                print(f"  已发送 {i+1}/{N}")
                time.sleep(0.05)
        # 第二轮：单 KEY 高量 + 假上游真实回包（带 usage），触发建议引擎并填 KEY × Token
        providers = call("/admin/api/providers").get("providers") or []
        pv = next((p for p in providers if p.get("name") == PROVIDER), None)
        if pv:
            fields = ("base_url", "api_key_env", "api_mode", "kind", "default_model",
                      "timeout", "local", "extra_headers")
            provider_saved = {k: pv.get(k) for k in fields}
            payload = dict(provider_saved)
            payload["base_url"] = FAKE_L2 + "/v1"
            call(f"/admin/api/providers/{PROVIDER}", "PUT", payload)
            hot = call("/admin/api/keys/generate", "POST", {
                "name": f"演示-高量KEY-{int(time.time())}", "owner": "演示",
                "note": "触发策略建议（非生产）",
            })["item"]["key_plain"]
            pool2 = BENIGN * 3 + SENSITIVE * 2
            for i in range(HIGH_VOLUME):
                text = pool2[i % len(pool2)]
                req = urllib.request.Request(BASE + "/v1/chat/completions", data=json.dumps({
                    "model": f"{PROVIDER}/qwen2.5:7b", "max_tokens": 8,
                    "messages": [{"role": "user", "content": text}],
                }, ensure_ascii=False).encode("utf-8"), headers={
                    "Content-Type": "application/json",
                    "Authorization": "Bearer " + hot,
                    "X-Upstream-Api-Key": "demo-upstream",
                })
                try:
                    with urllib.request.urlopen(req, timeout=20) as r:
                        r.read()
                    ok += 1
                except urllib.error.HTTPError as e:
                    print(f"  高量请求 {i+1} HTTP {e.code}: {e.read()[:80]!r}")
                except Exception as e:
                    print(f"  高量请求 {i+1} 失败: {str(e)[:80]}")
                if (i + 1) % 200 == 0:
                    print(f"  高量已发送 {i+1}/{HIGH_VOLUME}")
            call(f"/admin/api/providers/{PROVIDER}", "PUT", provider_saved)
            provider_saved = None
        finished = datetime.utcnow()
        print(f"网关请求完成：{ok}/{N + HIGH_VOLUME} 成功，等待审计落库 8s…")
        time.sleep(8)

        # 轮次标记（/l2-round、/l2-rounds 从这两个文件读）
        mark = {"since": (started - timedelta(seconds=5)).strftime("%Y-%m-%d %H:%M:%S"),
                "started_at": (started + timedelta(hours=8)).strftime("%m-%d %H:%M:%S"),
                "planned": N + HIGH_VOLUME, "sent": ok,
                "finished_at": finished.strftime("%Y-%m-%d %H:%M:%S")}
        vardir = os.path.join(ROOT, "var")
        os.makedirs(vardir, exist_ok=True)
        with open(os.path.join(vardir, "l2-round.json"), "w", encoding="utf-8") as f:
            json.dump(mark, f, ensure_ascii=False, indent=2)
        with open(os.path.join(vardir, "l2-rounds.jsonl"), "a", encoding="utf-8") as f:
            f.write(json.dumps({"started": mark["since"], "finished": mark["finished_at"],
                                "sent": ok, "laya": "demo-shadow"}, ensure_ascii=False) + "\n")
        print("完成：已写入轮次标记，L2 配置即将还原")
    finally:
        if provider_saved:
            try:
                call(f"/admin/api/providers/{PROVIDER}", "PUT", provider_saved)
            except Exception as e:
                print("还原 provider 配置失败：", str(e)[:120])
        try:
            call("/admin/api/l2-config", "PUT", {k: v for k, v in saved.items() if v is not None})
        except Exception as e:
            print("还原 L2 配置失败：", str(e)[:120])
        # 管理 API 保存规则/provider/L2 配置会重写 yaml；最后按字节还原，避免误改生产配置
        for name, raw in config_snapshot.items():
            path = ROOT / name
            if raw is not None and path.exists() and path.read_bytes() != raw:
                path.write_bytes(raw)
        srv.shutdown()
        srv.server_close()


if __name__ == "__main__":
    main()
