import { pidOf } from './src/utils/pid.js';

const mocks = [
  { name: "3D (1)", id: "1", category: "3D" },
  { name: "3D (2)", id: "2", category: "3D" },
  { name: "Nam (1)", _row: "1", _tab_gid: "123" },
  { name: "Nam (2)", _row: "2", _tab_gid: "123" }
];

mocks.forEach(m => {
  console.log("Item:", m.name, "-> PID:", pidOf(m));
});
