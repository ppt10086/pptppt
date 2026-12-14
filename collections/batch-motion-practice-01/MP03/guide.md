# 03　订单增量拆解

**用途**：演示一份门店周报。先说本周多了多少订单，再说明哪类订单贡献最多，最后明确下周要核查的客群。适合把增量拆成两项正贡献的汇报，例如线下与线上、新客与老客。不同来源一增一减时，需改用带零轴的正负图。

**动效解释什么**：第 1 页右边 5 条橙带代表新增 200 单。进入第 2 页时，25 条深色带缩到右上角，原有 5 条橙带展开，最后 3 条变蓝。第 3 页保留这 5 条色带，首购淡成灰色，观众能直接数出 5 条里有 3 条来自复购。这里的 60% 是复购对增量的贡献，并非复购率。

## 如何使用

1. 用支持「平滑」切换的 PowerPoint 桌面版打开 PPTX，三页一起复制到报告中，选择「保留源格式」。按 F5 开始，按两次方向右键，每次待切换结束再继续。旧版可能只显示淡化。
2. 上周与本周均统计已支付、未退款的订单。两周的门店、退款截止规则须相同。一位顾客的首笔有效订单算首购，后续算复购。示例数据如下：

| 分类 | 上周 | 本周 | 增量 |
| --- | ---: | ---: | ---: |
| 首购 | 400 | 480 | 80 |
| 复购 | 600 | 720 | 120 |
| 合计 | 1,000 | 1,200 | 200 |

3. 双击页面文字替换数字和单位，同步更新三页的周次、页脚、数据来源与演讲者备注。第 1 页增长率 = (1,200 − 1,000) ÷ 1,000 = 20%；第 2 页两项相加为 200；第 3 页复购增量 ÷ 总增量 = 120 ÷ 200 = 60%。最后一行改为本次汇报要落实的动作。
4. 图形是逐条可编辑的原生形状，数值是文本框，不绑定 Excel。等比例换数时只改文字。例如首购 200 增至 240、复购 300 增至 360，总量 500 增至 600，首购和复购分别增加 40、60，每条改为 20 单，两项百分比不变。
5. 若换了比例，先选能整除上周总量和两项增量的单位。三组条数分别为上周总量、首购增量、复购增量除以单位。用「开始 → 选择 → 选择窗格」定位色带，复制或删减，横向等距分布，同页同类的每条宽度一致。第 1、2 页同时改基数条，第 1、2、3 页同时改增量条。条数过密时改用连续面积图，不要保留原条数却只换数字。

## 制作与切换参数

- 宽屏 16:9，1280 × 720 设计坐标，字体为微软雅黑。底色 #F9F6EF，基数 #1C2424，增量与首购 #D8461D，复购 #1749CB，末页次要项 #B4B8B3。数字按色带条数计量，不按跨页变化的面积计量。
- 第 1 页图形区 (66,312) 至 (1213,518)。深色基数条命名 !!base-01 至 !!base-25；最右边橙色条分为 !!first-01、!!first-02 和 !!repeat-01 至 !!repeat-03。每个名称在同一页仅用一次，保留两个英文感叹号。
- 复制第 1 页作为第 2 页。把基数条缩到 (858,140)，总宽 352、高 55；把两条首购带放在 (66,302)，总宽 474、高 216；三条复购带改蓝，放在 (537,302)，总宽 677、高 216。首购与复购标签的名称分别为 !!first-label、!!repeat-label。
- 复制第 2 页作为第 3 页，移除基数条。把两条首购带改成灰色并移至 (585,155)，总宽 276、高 248。复购带移至 (827,155)，总宽 382、高 248。保持层级和同名对象的对应关系，左侧排贡献比例与算式。
- 选择第 2、3 页，分别设置「切换 → 平滑 → 效果选项 → 对象」，持续时间 1.50 秒和 1.35 秒，单击换片。形状不成组，保持逐条匹配；改过条数时先在相邻页检查新增名称对应。PowerPoint 控制原生切换缓动，模板没有附加宏或嵌入视频。

## 预览与验收边界

同包 MP4 是基于导出 PPTX 静态渲染和图形坐标制作的**动效模拟预演**，不是 PowerPoint 实播录屏。画面 1280 × 720，40 帧/秒，12 秒。第 1 次过渡在 2.30–3.80 秒，第 2 次在 6.55–7.90 秒。PPTX 本身由讲者单击切换。实播时先确认原有五条一一连续变形，再核对两条灰、三条蓝落点与标签。尚无 PowerPoint 实播及原视频逐帧相似度结果。

## 来源与许可

参考 Chart.js 官方的[分组堆叠柱状图示例](https://www.chartjs.org/docs/latest/samples/bar/stacked-groups.html)，借鉴同一总量下拆分系列的方法。此件是方法启发的独立排版，所有数字为模拟数据；未拷贝源码、原图或视频，不属于逐帧复刻。原项目 [GitHub 许可](https://github.com/chartjs/Chart.js/blob/master/LICENSE.md) 如下，仅适用于该项目：

The MIT License (MIT)

Copyright (c) 2014-2024 Chart.js Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


