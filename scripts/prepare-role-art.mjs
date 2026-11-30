import sharp from 'sharp';
const source='assets/source/role-atlas.png';
const {width,height}=await sharp(source).metadata();
const roles=['wolf','elderWolf','nightmare','graveWolf','villager','guard','hunter','witch','seer','halfWolf','elder','shaman','detective','medium','fool','bounty','arsonist','cupid','day','night'];
for(const [i,role] of roles.entries()){
  const x=i%5,y=Math.floor(i/5),left=Math.round(x*width/5),top=Math.round(y*height/4);
  await sharp(source).extract({left,top,width:Math.round((x+1)*width/5)-left,height:Math.round((y+1)*height/4)-top}).webp({quality:86}).toFile(`public/art/roles/${role}.webp`);
}
