// Reading notes for the data-sea and human layers. Both languages stay side by side on purpose.
import { en } from './i18n.js'
const pick = (zh, english) => (en ? english : zh)

const dataNotes = {
  robot: pick(
    [
      '具身操作',
      '把杯子稳稳放到架子上',
      '相机能拍到轨迹，机械臂能记录关节位置。换一副夹爪、换一只杯子，失败的方式也会改变。',
      '任务文件有没有标明物体材质、抓取失败和纠正过程？',
      'motor',
    ],
    [
      'Robot manipulation',
      'Setting a cup safely on a shelf',
      'Cameras capture the path and the arm records its joints. Change the gripper or the cup and it fails in a different way.',
      'Do the task files note materials, failed grasps and corrections?',
      'motor',
    ],
  ),
  touch: pick(
    [
      '触觉与力觉',
      '握一只刚好不滑落的杯子',
      '指尖的压力与滑动可以由传感器记录。怎样比较不同皮肤、材料和传感器下的触感？',
      '有没有同时记录接触面、力度和物体开始滑动的时刻？',
      'touch',
    ],
    [
      'Touch and force',
      'Holding a cup just firmly enough',
      'Sensors can record pressure and slip at the fingertip. How do you compare touch across skin, materials and sensors?',
      'Are the contact surface, the force and the moment of slipping recorded together?',
      'touch',
    ],
  ),
  motion: pick(
    [
      '动作捕捉',
      '身体如何在失衡后站稳？',
      '一组关节坐标能重现动作轮廓，却很难单独说明人何时察觉失衡、为何选择这一步。',
      '换一个人或一种地面，动作轨迹与反应是否仍有代表性？',
      'motor',
    ],
    [
      'Motion capture',
      'How does a body steady itself after a stumble?',
      'Joint coordinates redraw the movement. They hardly show when the person noticed the stumble or why they took that step.',
      'With another person or another floor, are the paths and reactions still typical?',
      'motor',
    ],
  ),
  eeg: pick(
    [
      '脑电 EEG',
      '走神从哪一秒开始？',
      '电极记录随时间变化的电信号。自我报告和行为反应能提供线索，仍难逐秒还原主观体验。',
      '记录来自多少人、多少个时段？同一人在日常环境中也有记录吗？',
      'mind',
    ],
    [
      'EEG',
      'In which second does the mind start to wander?',
      'Electrodes record signals over time. Self-reports and behaviour give clues, yet experience cannot be restored second by second.',
      'How many people and sessions were recorded? Were the same people recorded in daily life?',
      'mind',
    ],
  ),
  emg: pick(
    [
      '肌电 EMG',
      '手指怎样记住一段旋律？',
      '肌电记录可以和指法、力度、时间对齐。只看这一次演奏，很难还原演奏者多年练习中学会的纠错。',
      '是否同时记录了肌电、关节运动、练习历史和陌生曲目的表现？',
      'motor',
    ],
    [
      'EMG',
      'How do fingers remember a melody?',
      'Muscle signals can be aligned with fingering, force and time. One performance does not show the corrections learned over years.',
      'Were muscle signals, joint motion, practice history and unfamiliar pieces recorded together?',
      'motor',
    ],
  ),
  dialogue: pick(
    [
      '自然对话',
      '一句“没事”到底是什么意思？',
      '录音可以保留音量和停顿，转写可以保留措辞。对话双方共同经历过、却没在对话里说出的事情很难进入语料。',
      '是否保留先前的互动和说话者对这句话的解释？',
      'talk',
    ],
    [
      'Natural conversation',
      'What does “it’s fine” really mean?',
      'Audio keeps loudness and pauses, a transcript keeps the words. What both speakers lived through and never said rarely enters a corpus.',
      'Are earlier exchanges and the speaker’s own reading of the line preserved?',
      'talk',
    ],
  ),
  geo: pick(
    [
      '地理与遥感',
      '一片地表究竟被看过几次？',
      '同一地点在不同季节、分辨率和云量下能提供不同信息。整齐的地图也可能来自零散测线和插值。',
      '分母可以取固定分辨率下的地理网格，每格分别统计有效观测日。',
      'ice',
    ],
    [
      'Geography and remote sensing',
      'How often has a patch of land been seen?',
      'One place tells different things by season, resolution and cloud. A tidy map may come from scattered survey lines and interpolation.',
      'A fixed-resolution grid can serve as the denominator, with valid observation days counted per cell.',
      'ice',
    ],
  ),
  sea: pick(
    [
      '海洋观测',
      '海沟壁上有哪些生物？',
      '地形测深、相机影像和海水采样有不同的覆盖范围。沿一条潜航路线看到的景象很难代表整条海沟。',
      '按深度与航线统计实际成像面积，另记重复造访次数。',
      'trench',
    ],
    [
      'Ocean observation',
      'What lives on the walls of a trench?',
      'Depth sounding, camera footage and water samples cover different areas. One dive line hardly stands for a whole trench.',
      'Count the area really imaged by depth and route, and note repeat visits separately.',
      'trench',
    ],
  ),
  climate: pick(
    [
      '气象与气候',
      '连续曲线背后有多少天的实测？',
      '月均值可能来自不同数量的有效观测日。长期记录还可能跨越仪器更换、替代站与插值。',
      '查看逐日有效率、站点迁移以及插值标记。',
      'time',
    ],
    [
      'Weather and climate',
      'How many measured days lie behind a smooth curve?',
      'Monthly means can rest on different numbers of valid days. Long records may span new instruments, substitute stations and interpolation.',
      'Look at daily validity, station moves and interpolation flags.',
      'time',
    ],
  ),
  sky: pick(
    [
      '天文观测',
      '怎样推断遥远行星的环境？',
      '望远镜能留下光谱和亮度曲线。观测方位、持续时长和目标亮度决定了哪些线索能够留下。',
      '按目标和观测时长比较有效信号，分开整理直接测量与模型推断。',
      'planet',
    ],
    [
      'Astronomy',
      'How do we infer conditions on a distant planet?',
      'Telescopes leave spectra and light curves. Direction, duration and brightness decide which clues survive.',
      'Compare useful signal by target and exposure, and keep direct measurements apart from model inference.',
      'planet',
    ],
  ),
}

const humanNotes = {
  motor: {
    group: 'lived',
    related: ['emg', 'motion', 'robot'],
    ...pick(
      {
        name: '肌肉记忆',
        title: '手还记得，嘴却说不清',
        question: '多年没骑车，再跨上去时，你是怎样及时找回平衡的？',
        known: '摄像、惯性传感器和表面肌电可以同步记录动作与肌肉活动。',
        gap: '一次成功动作没有留下此前成百上千次微调的历史。当事人也未必能逐项说出下一秒如何发力。',
      },
      {
        name: 'Muscle memory',
        title: 'The hand remembers what words cannot say',
        question: 'After years without a bicycle, how did you find your balance in time?',
        known: 'Video, inertial sensors and surface EMG can record movement and muscle activity together.',
        gap: 'One successful movement keeps no trace of the hundreds of small corrections before it. The rider may not be able to list them either.',
      },
    ),
    ref: [
      'https://about.fb.com/wp-content/uploads/2025/03/sEMG_121924_final-2.pdf',
      pick('腕部表面肌电与手势记录', 'Surface EMG at the wrist and gestures'),
    ],
  },
  touch: {
    group: 'lived',
    related: ['touch', 'robot'],
    ...pick(
      {
        name: '触感与手艺',
        title: '揉到什么时候才算刚好？',
        question: '面团回弹的那一下，师傅凭什么决定停手？',
        known: '能测力、温度、含水量，也能请熟练者标出他认为合适的时刻。',
        gap: '每批面粉不同。手感、预期和动作会一起改变，只存最后的力度值会漏掉判断过程。',
      },
      {
        name: 'Touch and craft',
        title: 'When has the dough been kneaded enough?',
        question: 'At that one spring of the dough, what tells the baker to stop?',
        known: 'Force, temperature and moisture can be measured, and an expert can mark the right moment.',
        gap: 'Every batch of flour differs. Feel, expectation and movement change together, so the final force alone loses the judgement.',
      },
    ),
  },
  mind: {
    group: 'lived',
    related: ['eeg', 'dialogue'],
    ...pick(
      {
        name: '心理过程',
        title: '念头是怎样变的？',
        question: '你什么时候从专心读书变成了想明天的事？',
        known: '可以在一天中多次询问当时的感受，也能记录正在进行的活动。',
        gap: '两次询问之间的变化仍会遗漏。事后描述也难以完整重现注意力、回忆和感受的先后。',
      },
      {
        name: 'States of mind',
        title: 'How does a thought turn into another?',
        question: 'When did you stop reading and start thinking about tomorrow?',
        known: 'People can be asked several times a day how they feel and what they are doing.',
        gap: 'Changes between two prompts are lost. A later account rarely restores the order of attention, memory and feeling.',
      },
    ),
    ref: [
      'https://pubmed.ncbi.nlm.nih.gov/42757955/',
      pick('日常心理体验采样研究', 'A study sampling everyday experience'),
    ],
  },
  talk: {
    group: 'lived',
    related: ['dialogue'],
    ...pick(
      {
        name: '未说出口的语境',
        title: '一句话，只有两个人听得懂',
        question: '老朋友说“还是那个地方”，为什么你不需要再问地址？',
        known: '聊天记录或获准采集的语音可以保留词句、停顿和部分上下文。',
        gap: '共同的过去可能从未写下。即使存在私人记录，也未必有同意把它们整理成公开数据集。',
      },
      {
        name: 'Unspoken context',
        title: 'A sentence only two people understand',
        question: 'An old friend says “the usual place”. Why do you not ask for the address?',
        known: 'Chat logs or recordings made with consent keep words, pauses and part of the context.',
        gap: 'A shared past may never have been written down. Where private records exist, there may be no consent to publish them.',
      },
    ),
    ref: [
      'https://catalog.ldc.upenn.edu/LDC97S62',
      pick('LDC · Switchboard 电话对话语料', 'LDC · Switchboard telephone speech corpus'),
    ],
  },
  trench: {
    group: 'far',
    related: ['sea', 'geo'],
    case: 'ocean',
    ...pick(
      {
        name: '深海海沟',
        title: '潜水器灯光以外',
        question: '一台相机沿海沟底部经过，留下的几小时影像代表了多大范围？',
        known:
          '有声呐地形、潜水器影像和样品。2025 年的一项研究估算，获得直接影像的深海海底面积不到 0.001%。',
        gap: '这是全球深海海底的估计。单条海沟中尚未照到的位置，以及同一地点多年间的变化，仍需单独测量。',
      },
      {
        name: 'Ocean trenches',
        title: 'Beyond the submersible’s lights',
        question: 'A camera passes along the floor of a trench. How much ground do those few hours stand for?',
        known:
          'There are sonar maps, submersible footage and samples. A 2025 study estimates that less than 0.001% of the deep seafloor has been imaged directly.',
        gap: 'That figure is for the deep seafloor worldwide. Unlit parts of one trench, and changes at one spot over years, still need their own measurements.',
      },
    ),
    ref: [
      'https://repository.library.noaa.gov/view/noaa/77629',
      pick('Bell 等 · 深海影像覆盖研究', 'Bell et al. · Visual coverage of the deep seafloor'),
    ],
  },
  ice: {
    group: 'far',
    related: ['geo', 'climate'],
    ...pick(
      {
        name: '南极冰盖深处',
        title: '穿过冰层去看地下',
        question: '厚冰下的古河谷怎样延伸，谷底的每一处都是什么样子？',
        known: '研究人员通过穿冰雷达等资料识别出东南极冰盖下的古老地貌。',
        gap: '雷达测线之间的细节与局部地质环境需要推断和验证。绘制出连续表面，不等于每一点都有人到过。',
      },
      {
        name: 'Under the Antarctic ice',
        title: 'Looking through the ice at the land below',
        question: 'How do ancient valleys run under thick ice, and what does each stretch of floor look like?',
        known: 'Ice-penetrating radar and other data revealed old landscapes beneath the East Antarctic ice sheet.',
        gap: 'Detail between radar lines and local geology has to be inferred and checked. A continuous surface on a map does not mean anyone has been there.',
      },
    ),
    ref: [
      'https://www.bas.ac.uk/news/ancient-river-landscapes-discovered-beneath-east-antarctica/',
      pick('英国南极调查局 · 冰下地貌', 'British Antarctic Survey · Landscapes under the ice'),
    ],
  },
  sub: {
    group: 'far',
    related: [],
    ...pick(
      {
        name: '亚原子世界',
        title: '轨迹从何而来？',
        question: '碰撞过后，哪些信息进入了探测器，哪些只能间接推断？',
        known: '探测器记录粒子与材料相互作用留下的电信号。研究人员可以据此重建径迹并估计动量。',
        gap: '受探测器几何范围和灵敏度限制，实验记录的是特定条件下的信号。完整的微观过程无法直接从一份径迹表读出。',
      },
      {
        name: 'Subatomic world',
        title: 'Where do the tracks come from?',
        question: 'After a collision, what reaches the detector and what can only be inferred?',
        known: 'Detectors record electrical signals left by particles in matter. Tracks and momentum are reconstructed from them.',
        gap: 'Geometry and sensitivity limit what is recorded. A table of tracks does not show the complete microscopic process.',
      },
    ),
    ref: [
      'https://home.cern/science/experiments/how-detector-works/',
      pick('CERN · 粒子探测器的工作方式', 'CERN · How a detector works'),
    ],
  },
  planet: {
    group: 'far',
    related: ['sky'],
    ...pick(
      {
        name: '系外行星',
        title: '星光里的另一颗世界',
        question: '遥远行星在恒星前经过时，光能告诉我们多少关于它的事？',
        known: '行星凌日会改变我们看到的恒星亮度。光变和光谱能为行星大小与大气成分提供证据。',
        gap: '一段远距离信号不能还原行星每处地表和局地天气。这里的空白还取决于距离、观测方式与模型。',
      },
      {
        name: 'Exoplanets',
        title: 'Another world in the starlight',
        question: 'When a distant planet crosses its star, how much can the light tell us?',
        known: 'A transit changes the brightness we see. Light curves and spectra give evidence of size and atmosphere.',
        gap: 'A faint distant signal cannot restore every surface or local weather. What stays blank also depends on distance, method and model.',
      },
    ),
    ref: [
      'https://science.nasa.gov/exoplanets/whats-a-transit/',
      pick('NASA · 凌日观测', 'NASA · Observing transits'),
    ],
  },
  time: {
    group: 'far',
    related: ['climate', 'geo'],
    case: 'time',
    ...pick(
      {
        name: '漫长的变化',
        title: '跨越一生的观测',
        question: '一场大火过去几十年后，森林会以怎样的顺序恢复？',
        known: '长期样地、气象记录和遥感序列能留下不同时点的状态。',
        gap: '持续、同口径的采集需要跨越设备、团队乃至研究者的一生。有些结果要再过几十年才能验证。',
      },
      {
        name: 'Slow change',
        title: 'Observations longer than a lifetime',
        question: 'Decades after a fire, in what order does a forest come back?',
        known: 'Long-term plots, weather records and satellite series keep the state at different moments.',
        gap: 'Steady, comparable records must outlast instruments, teams and even researchers. Some results can only be checked decades from now.',
      },
    ),
    ref: [
      'https://www.nsf.gov/science-matters/understanding-long-term-changes-global-ecosystems',
      pick('NSF · 长期生态研究', 'NSF · Long-term ecological research'),
    ],
  },
}

export { dataNotes, humanNotes }
