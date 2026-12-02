import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const states = {
  active: { label: '进行中', color: '#82c6ff' },
  waiting: { label: '等待中', color: '#ffc286' },
  done: { label: '已完成', color: '#8de6b6' },
  idle: { label: '待命', color: '#b2bec7' },
};
const get = id => document.getElementById(id);
const viewport = get('viewport');
const seats = [[-4.4,-2.25], [0,-2.25], [4.4,-2.25], [-2.4,2.15], [2.4,2.15]];
let selected = 0;
const formatTime = value => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function indicator(key, label = states[key].label) {
  const badge = element('span', '', 'status');
  badge.style.setProperty('--state', states[key].color);
  badge.append(element('i', '', 'dot'), label);
  return badge;
}

function fillDashboard(data) {
  get('occupancy').textContent = `${data.members.length} 个工位`;
  for (const key of Object.keys(states)) get('legend').append(indicator(key));
  function update(next) {
    data = next;
    get('project-title').textContent = `《${data.project.title}》`;
    get('format').textContent = data.project.format;
    get('handoff').replaceChildren();
    for (const step of data.handoff) {
      const row = element('li');
      const text = element('div');
      text.append(element('strong', step.name), element('small', step.label));
      row.style.setProperty('--state', states[step.status].color);
      row.append(element('i', '', 'dot'), text);
      get('handoff').append(row);
    }
    tags.forEach((button, index) => {
      const member = data.members[index];
      button.style.setProperty('--state', states[member.status].color);
      button.querySelector('small').textContent = `${member.role} · ${states[member.status].label}`;
    });
    select(selected);
  }
  const tags = data.members.map((member, index) => {
    const button = element('button', '', 'tag');
    button.type = 'button';
    button.append(element('i', '', 'dot'), element('strong', member.name), element('small'));
    button.addEventListener('click', () => select(index));
    get('labels').append(button);
    return button;
  });
  function select(index) {
    selected = index;
    const member = data.members[index];
    tags.forEach((tag, i) => tag.setAttribute('aria-pressed', String(i === index)));
    const fields = element('dl');
    for (const [label, value] of [['分工',member.duty], ['当前任务',member.task], ['一句话进展',member.progress],
      ['状态来源',member.source], ['更新时间',formatTime(member.updatedAt)], ['会话 ID',member.sessionId], ['结果',member.result]]) {
      if (!value) continue;
      fields.append(element('dt', label), element('dd', value));
    }
    if (member.tasks?.length) fields.append(element('dt', '会话记录'));
    for (const task of member.tasks ?? []) {
      const row = element('dd');
      row.append(indicator(task.status), element('div', task.title),
        element('small', [formatTime(task.updatedAt), task.sessionId, task.result].filter(Boolean).join(' · ')));
      fields.append(row);
    }
    get('details').replaceChildren(indicator(member.status), element('h3', member.name),
      element('p', member.role, 'role'), fields);
  }
  update(data);
  return { tags, select, update };
}

function buildOffice(members, { tags, select }) {
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label', '可旋转和缩放的 3D 办公室');
  viewport.prepend(renderer.domElement);
  const camera = new THREE.OrthographicCamera(-10,10,6,-6,.1,80);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minAzimuthAngle = -.34;
  controls.maxAzimuthAngle = .52;
  controls.minPolarAngle = .58;
  controls.maxPolarAngle = 1.03;
  controls.minZoom = .85;
  controls.maxZoom = 1.48;
  camera.position.set(4.2,13,17);
  controls.target.set(0,.35,0);
  controls.update();
  controls.saveState();

  scene.add(new THREE.HemisphereLight('#fff4df', '#6a9b9c', 2.05));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(-7,12,4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera, {left:-10,right:10,top:10,bottom:-10,far:40});
  sun.shadow.normalBias = .035;
  scene.add(sun);

  const materials = new Map();
  function mesh(parent, geometry, color, x, y, z, glow = false) {
    const key = color + glow;
    if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({
      color, roughness:.78, emissive:glow ? color : '#000000', emissiveIntensity:glow ? .65 : 0,
    }));
    const object = new THREE.Mesh(geometry, materials.get(key));
    object.position.set(x,y,z);
    object.castShadow = true;
    object.receiveShadow = true;
    parent.add(object);
    return object;
  }
  const box = (p,color,x,y,z,w,h,d,glow) => mesh(p,new THREE.BoxGeometry(w,h,d),color,x,y,z,glow);
  const tube = (p,color,x,y,z,r1,r2,h,glow) => mesh(p,new THREE.CylinderGeometry(r1,r2,h,20),color,x,y,z,glow);
  const frame = '#28383d', wood = '#be9a73', cloth = '#416566', wall = '#54696a';

  box(scene,'#29393b',0,-.28,0,14.6,.5,9.8);
  for (let row=0; row<8; row++) {
    for (let col=0; col<6; col++) {
      box(scene,(row+col)%3 === 0 ? '#9aa19a' : '#a4aba3',-6.075+col*2.43,-.025,-4.2875+row*1.225,2.419,.05,1.214);
    }
  }
  box(scene,wall,0,1.15,-4.85,14.6,2.3,.16);
  box(scene,wall,-7.24,.83,-2.05,.16,1.66,5.5);
  box(scene,'#839b93',0,2.3,-4.85,14.6,.09,.2);
  box(scene,frame,0,.09,-4.74,14.38,.18,.08);
  for (const x of [-4.4,0,4.4]) {
    box(scene,frame,x,1.46,-4.75,3.25,1.23,.055);
    box(scene,'#9abbb7',x,1.46,-4.713,3.06,1.04,.035);
    box(scene,wall,x,1.46,-4.685,.05,1.04,.025);
    box(scene,wall,x,1.52,-4.685,3.06,.04,.025);
    box(scene,wood,x,.82,-4.65,3.34,.07,.23);
  }
  function plant(x,z) {
    tube(scene,'#817263',x,.26,z,.33,.24,.52);
    tube(scene,'#443c32',x,.52,z,.29,.29,.02);
    for (let i=0;i<7;i++) {
      const angle = i*2.4;
      const leaf = mesh(scene,new THREE.SphereGeometry(.22,10,8),i%2 ? '#507c58' : '#68895e',
        x+Math.sin(angle)*.24,.82+i*.04,z+Math.cos(angle)*.23);
      leaf.scale.set(.7,1.6,.48);
      leaf.rotation.set(Math.cos(angle)*.65,angle,Math.sin(angle)*.65);
    }
  }
  plant(-6.58,-3.82);
  plant(6.57,-3.82);
  box(scene,frame,5.75,.33,2.24,1.25,.66,1.95);
  box(scene,cloth,5.75,.69,2.24,1.13,.22,1.83);
  box(scene,cloth,6.27,.95,2.24,.22,.65,1.9);
  plant(6.3,3.95);

  const statusMaterials = [];
  const groups = seats.map(([x,z],index) => {
    const group = new THREE.Group();
    group.position.set(x,0,z);
    group.userData.seat = index;
    scene.add(group);
    const color = states[members[index].status].color;
    box(group,'#6e817b',0,.012,.36,3.45,.021,2.93);
    box(group,wood,0,.95,-.25,2.96,.14,1.48);
    for (const legX of [-1.29,1.29]) {
      for (const legZ of [-.82,.3]) box(group,frame,legX,.45,legZ,.1,.9,.1);
      box(group,frame,legX,.24,-.26,.075,.075,1.15);
    }
    box(group,frame,0,1.045,-.59,.65,.06,.4);
    box(group,frame,0,1.23,-.61,.13,.35,.11);
    box(group,frame,0,1.63,-.63,1.5,.84,.12);
    box(group,'#233536',0,1.64,-.562,1.38,.69,.018);
    const screen = box(group,color,-.38,1.76,-.549,.49,.055,.012,true);
    box(group,'#638079',-.16,1.62,-.548,.93,.025,.012);
    box(group,'#638079',-.33,1.52,-.548,.6,.025,.012);
    box(group,frame,0,1.041,.03,.76,.035,.27);
    box(group,'#eee8d9',-.98,1.046,.08,.39,.047,.32);
    tube(group,'#f0ebdf',-.95,1.12,-.45,.13,.11,.19);
    tube(group,'#564336',-.95,1.219,-.45,.108,.108,.009);
    tube(group,frame,1.04,1.045,-.56,.19,.19,.045);
    tube(group,frame,1.04,1.31,-.56,.034,.034,.53);
    tube(group,frame,1.04,1.59,-.45,.06,.21,.19);
    tube(group,'#fff1bf',1.04,1.496,-.45,.176,.176,.022,true);
    const lamp = tube(group,color,1.12,1.11,.19,.085,.11,.18,true);
    statusMaterials.push(screen.material.clone());
    screen.material = lamp.material = statusMaterials[index];
    tube(group,frame,0,.35,1.34,.09,.09,.56);
    for (let i=0;i<5;i++) {
      const angle = i * Math.PI * .4;
      const spoke = box(group,frame,Math.sin(angle)*.23,.13,1.34+Math.cos(angle)*.23,.065,.06,.47);
      spoke.rotation.y = angle;
      tube(group,frame,Math.sin(angle)*.45,.078,1.34+Math.cos(angle)*.45,.067,.067,.12);
    }
    box(group,cloth,0,.61,1.34,.78,.16,.76);
    box(group,frame,0,.85,1.67,.48,.55,.085);
    box(group,cloth,0,1.07,1.7,.76,.52,.15);
    for (const side of [-1,1]) {
      box(group,frame,side*.42,.72,1.4,.055,.23,.07);
      box(group,frame,side*.42,.85,1.4,.09,.052,.36);
    }
    return group;
  });

  const projected = new THREE.Vector3();
  function draw() {
    renderer.render(scene,camera);
    groups.forEach((group,i) => {
      projected.set(group.position.x,2.38,group.position.z-.49).project(camera);
      tags[i].style.left = `${(projected.x+1)*50}%`;
      tags[i].style.top = `${(1-projected.y)*50}%`;
      tags[i].style.zIndex = i === selected ? '2' : '1';
    });
  }
  function resize() {
    const {clientWidth:width,clientHeight:height} = viewport;
    const aspect = width/height;
    const halfHeight = Math.max(5.7,8.1/aspect);
    Object.assign(camera,{left:-halfHeight*aspect,right:halfHeight*aspect,top:halfHeight,bottom:-halfHeight});
    camera.updateProjectionMatrix();
    renderer.setSize(width,height);
    draw();
  }
  controls.addEventListener('change',draw);
  new ResizeObserver(resize).observe(viewport);
  get('reset').addEventListener('click',() => controls.reset());
  tags.forEach(tag => tag.addEventListener('click',draw));
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  let down;
  renderer.domElement.addEventListener('pointerdown',event => {down = [event.clientX,event.clientY];});
  renderer.domElement.addEventListener('pointerup',event => {
    if (!down || Math.hypot(event.clientX-down[0],event.clientY-down[1]) > 6) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
    ray.setFromCamera(pointer,camera);
    const hit = ray.intersectObjects(groups)[0];
    if (!hit) return;
    let group = hit.object;
    while (group.userData.seat === undefined) group = group.parent;
    select(group.userData.seat);
    draw();
  });
  resize();
  return members => {
    members.forEach((member, index) => {
      const color = states[member.status].color;
      statusMaterials[index].color.set(color);
      statusMaterials[index].emissive.set(color);
    });
    draw();
  };
}

function report(message) {
  get('error').textContent = message;
  get('error').hidden = false;
}

let dashboard;
let updateOffice;
let previous;
let graphicsError;
const hosted = !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
const snapshotPath = 'l2045515902-pixel/team-office-board/refs/heads/main/data/status.json';

function liveSnapshotUrl() {
  // GitHub Raw ignores query strings in its cache key. Encode the same path with a fresh spelling.
  const stamp = Date.now().toString(2).padStart(48, '0');
  let bit = 0;
  const path = snapshotPath.replace(/[a-z0-9]/g, char =>
    stamp[bit++] === '1' ? `%${char.charCodeAt(0).toString(16)}` : char);
  return `https://raw.githubusercontent.com/${path}`;
}

async function loadStatus(url) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function refresh() {
  try {
    const data = hosted
      ? await loadStatus(liveSnapshotUrl()).catch(error => {
        if (dashboard) throw error;
        return loadStatus('./data/status.json');
      })
      : await loadStatus('./data/status.json');
    if (data.members.length !== seats.length || [...data.members,...data.handoff].some(item => !Object.hasOwn(states,item.status))) {
      throw new Error('状态数据需要包含五个工位及有效状态。');
    }
    const snapshot = JSON.stringify(data);
    if (!dashboard) {
      dashboard = fillDashboard(data);
      try {
        updateOffice = buildOffice(data.members,dashboard);
      } catch (error) {
        console.error(error);
        viewport.classList.add('fallback');
        viewport.querySelector('.toolbar').hidden = true;
        graphicsError = '当前浏览器无法渲染 3D 办公室。仍可选择成员查看详情。';
      }
    } else if (snapshot !== previous) {
      dashboard.update(data);
      updateOffice?.(data.members);
    }
    previous = snapshot;
    if (graphicsError) report(graphicsError);
    else get('error').hidden = true;
  } catch (error) {
    if (!dashboard) get('details').textContent = '工位数据加载失败';
    report(`状态暂时无法刷新，正在重试。 ${error.message}`);
  } finally {
    setTimeout(refresh, hosted ? 8000 : 2500);
  }
}
refresh();
