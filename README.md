# dsh-plugin-garmin-dashboard

DeepSeek Harness 插件。用佳明官方 Personal API，只读你自己的手表和健康数据。中国区和国际区都可以用。Key 表单在本页说明的最下面。

![佳明仪表盘](assets/screenshot-dashboard.png)

![深色界面](assets/screenshot-dashboard-dark.png)

![Key 只保存在本机](assets/screenshot-key.png)

Key 放在本机，不进对话，也不交给模型。访问令牌由插件向所选区域的官方主机换取：中国区是 `https://personal.connectapi.garmin.cn`，国际区是 `https://personal.connectapi.garmin.com`。令牌最长约 24 小时，提前一小时刷新。没有 refresh token。Key 和区域必须一致，插件不会把一把 Key 发到另一个区域。

接口路径与官方 Python 客户端 [garmin/connect-personal-api-python](https://github.com/garmin/connect-personal-api-python) 的只读封装一致。那个客户端是 Apache-2.0；这里是独立的 TypeScript 实现。

## 能查什么

模型可以直接问，例如「我昨晚睡得怎么样」「最近 7 天压力怎么样」「看一下最近几次跑步」。

| 工具 | 数据 |
| --- | --- |
| `garmin_status` | 检查 Key 和令牌，不返回凭据 |
| `garmin_profile_settings` | 个人资料设置 |
| `garmin_heart_rate_zones` | 心率区间 |
| `garmin_activity_types` | 活动类型 |
| `garmin_daily_summaries` | 每日汇总，含呼吸日摘要 |
| `garmin_steps` / `garmin_stress` / `garmin_hydration` | 步数、压力、饮水 |
| `garmin_sleep` / `garmin_sleep_summaries` | 睡眠 |
| `garmin_heart_rate` | 当日心率 |
| `garmin_hrv` / `garmin_hrv_summaries` | 心率变异性 |
| `garmin_spo2` | 血氧 |
| `garmin_body_battery` | 身体电量 |
| `garmin_vo2_max` / `garmin_fitness_age` | 最大摄氧量、健身年龄 |
| `garmin_weight` / `garmin_weight_goals` | 体重和目标 |
| `garmin_food_logs` | 饮食记录 |
| `garmin_wellness_activities` | 日常活动摘要 |
| `garmin_menstrual_summary` / `garmin_menstrual_day` | 生理周期 |
| `garmin_activities` / `garmin_activity` / `garmin_activity_workouts` | 活动列表、详情、关联课表 |
| `garmin_activity_file` | 把原始活动包下载到本机 |

不填日期时：中国区按北京时间的今天，国际区按这台电脑的时区。区间默认最近 7 天，含今天，最长 92 天。活动搜索最长 366 天，默认 10 条。过长的曲线只保留开头、结尾、条数，以及成对数值的最小最大值。

Personal API 是只读的。不能创建或删除课表，也不能改日历。官方没有单独的全天呼吸曲线，呼吸在每日汇总里。

## 申请 Key

中国区账号打开 [Personal API Key](https://connect.garmin.cn/app/settings/personalApiToken)，国际区账号打开 [Personal API Key](https://connect.garmin.com/app/settings/personalApiToken)，创建一把 Key。完整 Key 只显示一次。

## 配置

```sh
umask 077
mkdir -p ~/.dsh
printf '%s\n' '在这里粘贴 Key' > ~/.dsh/garmin-personal-api-key
chmod 600 ~/.dsh/garmin-personal-api-key
```

也可以打开插件页里的「佳明仪表盘」，在说明下面选择中国区或国际区，再粘贴 Key。保存后不再回显，写入的还是同一个 Key 文件。区域写在 `~/.dsh/garmin-personal-api-region`，内容是 `cn` 或 `global`。没有这个文件时按中国区处理。环境变量 `GARMIN_PERSONAL_API_KEY` 仍然优先于文件。`GARMIN_PERSONAL_API_REGION` 可以设成 `cn` 或 `global`，并优先于区域文件。自定义了 `DSH_HOME` 时，这些文件放在那个目录下。

令牌缓存写在 `~/.dsh/garmin-personal-api-token.json`。上次成功读到的面板写在 `~/.dsh/garmin-dashboard.json`，打开页面时先显示它，再在后台更新。活动原始包写在 `~/.dsh/garmin-activities/<活动 ID>.zip`。

## 安装

在 desktop profile 里：

```sh
dsh plugin --profile desktop add github:hyx-cn/dsh-plugin-garmin-dashboard
```

从源码目录安装时，在仓库根目录执行：

```sh
npm install
npm test
npm run build
dsh plugin --profile desktop add .
```

改完源码后重新 `npm run build`，再完全退出并重新打开 DeepSeek Harness。

完全退出并重新打开 DeepSeek Harness 后，左侧栏会出现「佳明仪表盘」，里面是今天的步数、睡眠、静息心率、压力、身体电量、血氧、呼吸，以及这些指标近 7 天的趋势。近 7 天的活动列在下面。右上角「分析今天」会打开名为「健康分析」的工作区，并开始当天的恢复分析。Key 在插件页的「佳明仪表盘」里，说明下面填写。对话里说「检查佳明连接」用的是同一把 Key。
