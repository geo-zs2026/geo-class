/* ===================================================================
   网站内容清单 —— 以后新增模型，只要在 TOPICS 里加一项即可
   （详细步骤见根目录「如何添加新模型.md」）

   字段说明：
     id       唯一英文标识，也是文件夹名，例如 'sanquan'
     status   'ready' 已上线 / 'soon' 计划中
     volume   教材册次（首页按它生成筛选按钮）
     book     卡片上显示的完整出处
     title    标题
     desc     简介（一两句话）
     tags     小标签
     cover    封面图（相对网站根目录）
     model    交互模型入口
     page     讲解页（可选）
     video    演示视频（可选）：{ src, poster, length, chapters: [[秒, '说明'], ...] }
     icon     计划中的专题没有封面时显示的表情
   =================================================================== */
window.SITE = {
  name: '地理可视化课堂',
  author: '一名高中生',            // ← 改成你的名字或昵称
  douyin: '',                       // ← 可填抖音号，例如 '@xxxx'
  year: 2026,
};

window.TOPICS = [
  {
    id: 'sanquan', status: 'ready',
    volume: '选择性必修1',
    book: '湘教版 · 选择性必修1 · 第三章 大气的运动',
    title: '三圈环流与气压带、风带',
    desc: '7 个气压带、6 个风带、三圈环流的形成过程。地球可在立体与平面间展开，每个带都能单独演示，拖动月份，对照雅典与阿布贾的气温降水图，观察季节移动。',
    tags: ['3D 交互', '立体⇄平面', '气候图联动', '演示视频', '课堂小测'],
    cover: 'media/sanquan-cover.jpg',
    model: 'models/sanquan/index.html',
    page: 'topic/sanquan.html',
    video: {
      src: 'media/sanquan.mp4', poster: 'media/sanquan-cover.jpg', length: '1:55',
      chapters: [[8, '形成过程 · 六步动画'], [58, '赤道低压 · 成云致雨'], [75, '西风带 · 地转偏向'], [93, '立体展开为平面'], [100, '信风带']],
    },
  },
  {
    id: 'elnino', status: 'ready',
    volume: '选择性必修1',
    book: '湘教版 · 选择性必修1 · 第四章 陆地水与洋流（海—气相互作用）',
    title: '厄尔尼诺与拉尼娜',
    desc: '赤道太平洋三维剖面：信风、暖池、温跃层、秘鲁上升流与沃克环流随状态连续变化；并排比较三种状态，在地球上查看典型影响，了解 2026 年案例。',
    tags: ['3D 交互', '三态对比', '演示视频', '全球影响'],
    cover: 'media/elnino-cover.jpg',
    model: 'models/elnino/index.html',
    page: 'topic/elnino.html',
    video: {
      src: 'media/elnino.mp4', poster: 'media/elnino-cover.jpg', length: '0:56',
      chapters: [[10, '模型亮相'], [19, '滑块 · 正常→厄尔尼诺'], [29, '等温线与海温距平'], [36, '拉尼娜 · 温跃层与鱼群'], [44, '形成过程 · 分步动画'], [50, '全球影响']],
    },
  },
  {
    id: 'earth-motion', status: 'ready',
    volume: '选择性必修1',
    book: '湘教版 · 选择性必修1 · 第一章 地球的运动',
    title: '地球的自转与公转',
    desc: '调节黄赤交角，跟踪太阳直射点。看一天中的昼夜交替和地方时，再用一米竖杆比较二分二至的正午太阳高度、日影和昼长，寻找极昼与极夜。',
    tags: ['3D 交互', '黄赤交角', '公转轨道', '地面观测', '课堂小测'],
    cover: 'media/earth-motion-cover.jpg',
    model: 'models/earth-motion/index.html',
    page: 'topic/earth-motion.html',
  },
  {
    id: 'tectonics', status: 'ready',
    volume: '选择性必修1',
    book: '湘教版 · 选择性必修1 · 第二章 岩石圈与地表形态',
    title: '板块运动与全球地震带',
    desc: '点选六大板块，找出全球三大地震带和中国主要地震带。亲手推拉板块、测量地形变化，对照真实震源剖面，回看汶川等地震实例。',
    tags: ['地震带', '中国地震', '板块构造', '三维剖面', '动手实验', '震源深度', '课堂小测'],
    cover: 'media/tectonics-cover.jpg',
    model: 'models/tectonics/index.html',
    page: 'topic/tectonics.html',
    video: {
      src: 'media/tectonics.mp4?v=2', poster: 'media/tectonics-video.jpg?v=2', length: '0:48',
      chapters: [[0,'交互地球'],[9,'全球地震带'],[12,'大洋板块俯冲'],[21,'大陆板块碰撞'],[27,'洋底扩张'],[33,'走滑与河道错距'],[42,'中国地震带与汶川地震']],
    },
  },
  {
    id: 'heating', status: 'soon', icon: '☀️',
    volume: '必修第一册',
    book: '湘教版 · 必修第一册 · 第三章 地球上的大气',
    title: '大气受热过程',
    desc: '太阳辐射、地面辐射、大气逆辐射，以及大气的削弱作用与保温作用。',
  },
  {
    id: 'currents', status: 'soon', icon: '🌊',
    volume: '选择性必修1',
    book: '湘教版 · 选择性必修1 · 第四章 陆地水与洋流',
    title: '洋流',
    desc: '世界表层洋流的分布规律，以及洋流对气候、渔场和航运的影响。',
  },
];
