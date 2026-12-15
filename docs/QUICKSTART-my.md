# Benchmark ကို အလွယ်ဆုံး run နည်း

အသေးစိတ်ကို [HOW-TO-RUN.md](HOW-TO-RUN.md) မှာ ကြည့်ပါ။ ဒီစာမှာက လုပ်ရမယ့် အဆင့်တွေချည်းပဲ ပါပါတယ်။

## ၁။ တခါပဲ လုပ်ရမယ့် ပြင်ဆင်မှု

Database နဲ့ Redis ကို ဖွင့်ပြီး benchmark တခုလုံး ပြီးတဲ့အထိ ဖွင့်ထားပါ။

```
git clone https://github.com/myatminlu/vecdo_benchmark
cd vecdo_benchmark/base && docker compose up -d && npm ci && cd ..
export DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/shopcore
export REDIS_URL=redis://127.0.0.1:6379
```

## ၂။ Workspace အားလုံး ဆောက်

```
harness/make-runs.sh
```

ပြီးရင် `~/vecdo-bench` folder ထွက်လာပါမယ်။ Case တခုချင်းမှာ Vecdo ထဲ ထည့်ရမယ့် `repo` နဲ့ agent ကို ပေးရမယ့် စာ `PROMPT.txt` ပါပါတယ်။

## ၃။ Benchmark folder ကို ဖျက်

```
cd .. && rm -rf vecdo_benchmark
```

Vecdo ထဲက agent တွေက ကွန်ပျူတာထဲက file မှန်သမျှကို ဖတ်နိုင်ပါတယ်။ ဒီ folder ထဲမှာ အဖြေတွေ ရှိနေလို့ agent မ run ခင် ဖျက်ထားရပါမယ်။

## ၄။ Agent တွေ run

- **Vecdo နဲ့:** `~/vecdo-bench/cases/<case>/repo` တခုချင်းကို Vecdo မှာ project အဖြစ် တခါ ထည့်ပါ။ ပြီးရင် case တခုချင်းမှာ task အသစ်ဖွင့်၊ model ရွေး၊ `PROMPT.txt` ထဲက စာကို ကူးထည့်ပြီး ပြီးတဲ့အထိ စောင့်ပါ။
- **Vecdo မပါဘဲ:** `~/vecdo-bench/plain/run1/<case>/repo` ထဲမှာ Codex ကို ဖွင့်ပြီး အဲ့ဒီ စာကိုပဲ ကူးထည့်ပါ။
- Agent က တခုခု မေးရင် "Use your judgment." လို့ပဲ ပြန်ပါ။
- Run တခုအတွင်း web search လုပ်တာ မြင်ရင် အဲ့ဒီ run ကို မှတ်ထားပြီး စုစုပေါင်းထဲ မထည့်ပါနဲ့။ Claude Code ရဲ့ web ကိုတော့ ပိတ်ပြီးသားပါ။

## ၅။ Score

Run တခု ပြီးတိုင်း benchmark ကို ပြန် clone ပြီး ဒီ command ကို run ပါ။

```
git clone https://github.com/myatminlu/vecdo_benchmark && cd vecdo_benchmark
harness/score-all.sh codex 1
```

`codex 1` နေရာမှာ ကိုယ် run ခဲ့တဲ့ setup နဲ့ run နံပါတ်ကို ထည့်ပါ။

- `plain`: Vecdo မပါ
- `codex`: Vecdo + Codex
- `cross`: Vecdo + Codex + Claude Code

အဖြေတွေက `~/vecdo-bench/results.csv` ထဲ ရောက်သွားပါမယ်။ Score ပြီးရင် clone ကို ပြန်ဖျက်ပြီးမှ နောက် run ကို စပါ။

## ပထမဆုံး အသေးလေး စမ်းရန်

အကုန်မ run ခင် case ၄ ခုနဲ့ setup ၃ ခုစလုံးကို တကြိမ်စီ စမ်းကြည့်ပါ။ Case တွေက `06-parallel-job-worker`၊ `13-price-cache`၊ `08-order-search-endpoint` နဲ့ `22-proration-failing-test` ပါ။
