/**
 * All user-facing UI text, in one place so it can be translated later.
 *
 * Code and comments stay English; only these strings are Chinese.
 */
export const copy = {
  appName: "Mertina",
  localTag: "local",
  footer: "SQLite · 单用户",
  version: "v0.3",
  gateway: {
    connecting: "正在连接 Gateway…",
    online: "已连接",
    offline: "未连接",
    offlineChip: "Gateway 未连接",
    storageChip: "会话存储不可用",
    errorChip: "Gateway 出错",
    offlineHint: "请先运行 uv run mertina gateway，页面会自动重新连接。",
    retry: "重试",
    reconnected: "已重新连接 Gateway",
  },
  sidebar: {
    label: "会话",
    open: "展开侧边栏",
    close: "收起侧边栏",
    newSession: "新建对话",
    search: "搜索或跳转",
    loadMore: "加载更早的会话",
    loading: "正在加载…",
    empty: "还没有会话",
    rename: "重命名",
    renameField: "会话标题",
    delete: "删除",
    deleteBlocked: "运行中的会话不能删除，请先停止",
  },
  groups: {
    today: "今天",
    yesterday: "昨天",
    week: "最近 7 天",
    earlier: "更早",
  },
  time: {
    justNow: "刚刚",
    minutesAgo: (minutes: number) => `${minutes} 分钟前`,
    hoursAgo: (hours: number) => `${hours} 小时前`,
    yesterdayAt: (clock: string) => `昨天 ${clock}`,
  },
  status: {
    running: "运行中…",
    unread: "有新回复",
  },
  session: {
    defaultTitle: "新对话",
    meta: (revision: number, messages: number) => `rev ${revision} · ${messages} 条消息`,
    renameHint: "点击重命名",
    notFound: "这个会话不存在，可能已被删除。",
    backToList: "回到最近的会话",
    emptyTitle: "今天想研究什么？",
    emptyBody: "对话保存在本机数据库里。刷新或关掉标签页不会打断正在运行的回答，回来后会自动接上。",
    historyPending: "这个会话有历史消息。对话视图会在下一个版本加入。",
    noSessions: "新建一个对话开始吧。",
  },
  toast: {
    renamed: "已重命名",
    renameConflict: "标题已在别处修改，已刷新为最新标题",
    deleted: (title: string) => `已删除「${title}」`,
    deleteFailed: (title: string) => `删除「${title}」失败，会话已恢复`,
    deleteBusy: "会话正在运行，不能删除",
    newReply: (title: string) => `「${title}」有新回复`,
    view: "查看",
    undo: "撤销",
    failed: "操作失败，请稍后再试",
  },
  palette: {
    label: "搜索或跳转",
    placeholder: "搜索会话标题，或输入命令…",
    commands: "命令",
    sessions: "会话",
    noMatch: (query: string) => `没有找到“${query}”`,
  },
  theme: {
    toggle: "切换明暗",
  },
} as const;
