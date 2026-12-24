import {atlas,printMap} from './atlas.js'
atlas(document.querySelector('main'),null,location.hash.slice(1).toUpperCase())
window.printMap=printMap
