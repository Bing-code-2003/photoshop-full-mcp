"use strict";

const commands = Object.freeze({
  "document.create": "新建文档",
  "document.close": "关闭文档",
  "layer.create": "新建图层",
  "document.export": "导出文档",
  "document.open_default": "打开默认目录中的文档",
  "document.save": "保存文档",
  "layer.rename": "重命名图层",
  "layer.delete": "删除图层",
  "selection.select_all": "全选",
  "selection.deselect": "取消选择",
  "history.undo": "撤销",
  "history.redo": "重做",
  "image.resize": "调整图像大小",
  "document.duplicate": "复制文档",
  "document.resize_canvas": "调整画布大小",
  "document.rotate": "旋转文档",
  "layer.group_create": "新建图层组",
  "layer.visibility_set": "设置图层可见性",
  "layer.opacity_set": "设置图层不透明度",
  "layer.translate": "移动图层",
  "layer.scale": "缩放图层",
  "layer.rotate": "旋转图层",
  "selection.invert": "反选",
  "selection.rectangle": "创建矩形选区",
  "text.create": "新建文字图层",
  "text.content_set": "修改文字内容",
  "text.character_style_set": "修改字符样式",
  "text.paragraph_style_set": "修改段落样式",
  "text.warp_style_set": "设置文字变形",
  "text.convert": "转换文字",
  "selection.ellipse": "创建椭圆选区",
  "selection.expand": "扩展选区",
  "selection.contract": "收缩选区",
  "selection.feather": "羽化选区",
  "selection.border": "设置选区边界",
  "layer.clipping_set": "设置剪贴蒙版",
  "layer.blend_mode_set": "设置混合模式",
  "layer.fill_opacity_set": "设置填充不透明度",
  "layer.locked_set": "设置图层锁定",
  "filter.gaussian_blur": "高斯模糊",
  "filter.sharpen": "锐化",
  "filter.add_noise": "添加杂色",
  "filter.pinch": "挤压",
  "filter.polar_coordinates": "极坐标",
  "filter.ripple": "波纹",
  "filter.spherize": "球面化",
  "filter.twirl": "旋转扭曲",
  "filter.zigzag": "水波",
  "filter.ocean_ripple": "海洋波纹",
  "filter.diffuse_glow": "扩散亮光",
  "filter.clouds": "云彩",
  "filter.difference_clouds": "分层云彩",
  "selection.color_range_dialog": "色彩范围",
  "selection.select_and_mask_dialog": "选择并遮住",
  "filter.liquify_dialog": "液化",
  "filter.vanishing_point_dialog": "消失点",
  "automation.batch_dialog": "批处理",
  "output.print_dialog": "打印",
  "application.preferences_dialog": "首选项",
  "application.workspace_dialog": "工作区",
  "channel.list": "列出通道",
  "channel.create": "新建通道",
  "channel.duplicate": "复制通道",
  "channel.delete": "删除通道",
  "channel.calculations_new": "计算并新建通道",
  "layer.apply_image": "应用图像",
  "path.list": "列出路径",
  "path.create": "新建路径",
  "path.geometry_get": "读取路径形状",
  "path.create_from_selection": "从选区创建路径",
  "path.select": "选择路径",
  "path.duplicate": "复制路径",
  "path.delete": "删除路径",
  "selection.polygon": "创建多边形选区",
  "selection.grow": "扩大选取",
  "selection.smooth": "平滑选区",
  "path.make_selection": "将路径转为选区",
  "action.list": "列出动作",
  "generative.fill": "生成式填充",
  "action.play": "播放动作",
  "action.record_dialog": "录制动作",
  "layer_comp.list": "列出图层复合",
  "layer_comp.create": "新建图层复合",
  "layer_comp.apply": "应用图层复合",
  "layer_comp.duplicate": "复制图层复合",
  "layer_comp.recapture": "重新捕捉图层复合",
  "layer_comp.reset": "重置图层复合",
  "layer_comp.delete": "删除图层复合",
  "document.color_mode_set": "更改颜色模式",
  "document.bits_per_channel_set": "更改通道位深",
  "document.profile_convert": "转换颜色配置文件",
  "document.metadata_summary_get": "读取文档元数据",
  "document.artboard_list": "列出画板",
  "layer.kind_inspect": "检查图层类型",
  "mask.properties_get": "读取蒙版属性",
  "mask.properties_set": "设置蒙版属性",
  "history.state_list": "列出历史状态",
  "history.state_activate": "切换历史状态",
  "generative.upscale": "生成式扩展分辨率",
  "neural.skin_smoothing": "皮肤平滑",
  "ui.camera_raw_filter": "Camera Raw 滤镜",
  "advanced.execute": "执行高级命令"
});

const risks = { read: "只读", edit: "编辑", destructive: "破坏性操作", external: "外部操作", credit: "消耗点数" };
const actions = {
  "host.describe": "读取连接信息", "state.get": "读取文档状态", "preview.get": "获取预览",
  "advanced.batchplay": "执行高级命令", "approval.request": "请求审批",
  "job.resume": "继续任务", "job.cancel": "取消任务", "command.execute": "执行命令"
};

function label(job) {
  const id = job.commandId || job.command_id || "";
  if (id.startsWith("validation:")) return "验证：" + (commands[id.slice(11)] || id.slice(11));
  return commands[id] || job.label || id;
}

function action(kind, payload) {
  return kind === "command.execute" && payload && label(payload) || actions[kind] || kind;
}

// Preserve server-provided details for unknown messages and user-written reasons.
function consequence(text, job) {
  if (!text) return "未提供操作说明";
  if (text === "Close the active document after saving") return "保存并关闭当前文档。";
  if (text === "Close the active document and discard unsaved changes") return "关闭当前文档，放弃所有未保存的更改。";
  if (text === job.label + "; arguments are bound to this approval") return label(job) + "。本次批准仅适用于当前参数。";
  if (text.startsWith("Raw batchPlay: ")) return text.replace("Raw batchPlay: ", "原始 batchPlay 命令：").replace("; reason: ", "。原因：");
  return text.replace(/^Run unverified UXP DOM command (\S+) on the active PS_MCP_VALIDATION_ temporary document$/, "在当前 PS_MCP_VALIDATION_ 临时文档中运行未经验证的 UXP DOM 命令 $1。");
}

module.exports = { label, action, consequence, risk: value => risks[value] || value };
