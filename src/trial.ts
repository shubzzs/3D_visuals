import * as three from 'three'

const scene = new three.Scene()
const camera = new three.PerspectiveCamera(75, window.innerWidth/window.innerHeight, 0.1, 1000)

const size = {
  width: window.innerWidth,
  height: window.innerHeight
};

const render = new three.WebGLRenderer()
render.setSize(size.width , size.height)
render.setAnimationLoop(animate)

document.body.appendChild(render.domElement)

const geometry = new three.BoxGeometry(1, 1, 1)
const material = new three.MeshBasicMaterial({color: 0x00ff00 })

const cube = new three.Mesh(geometry, material)

scene.add(cube)

camera.position.z = 5;

function animate(time:number)
{
  cube.rotation.x = time/2000;
  cube.rotation.y = time/1000;
  render.render( scene, camera );
  requestAnimationFrame(animate)
}

requestAnimationFrame(animate)




