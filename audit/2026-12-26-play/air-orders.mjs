// Test inputs for fresh seed 7 positions only. Never translate a player's
// orders or an archived save. Both target sectors and tasks stay fixed.
// The new airfield allocation changes which aircraft can reach them.
export function currentAirOrder(order){
  if(order.campaign==='A7.pin.day.D3701')return {campaign:'A13.pin.day.D3701'}
  if(order.campaign==='C5.pin.day.C4120')return {campaign:'C6.pin.day.C4120'}
  return order
}
