// Service catalogue and service packages reviewed from JANA 69.xlsx (six sheets).
//
// Rules used while preparing this library:
// - Rows were grouped by vehicle system, not copied one-to-one. Duplicate rows
//   and spelling variants (Coolent/Coolant, Geare/Gear, Break/Brake, Tinkring/
//   Tinkering, Grece/Grease, Reare/Rear, etc.) are one entry.
// - Single alphabetic letters and pure notes ("G", "H", "Additional Work
//   Required") are not services and are left out.
// - No prices are invented. Every defaultPrice starts empty, and every
//   taxPercent starts empty (billing uses the default GST rate from Settings
//   until Jana sets a rate). Prices are set in Settings > Services.
// - Descriptions stay close to Jana's wording so he recognizes each line.
// - The built-in list is only a default. Settings > Services stores the
//   working copy, so Jana can rename, re-price, hide or add entries.

export const CATALOG_GROUPS = [
  { id: 'engine', labelKey: 'catalog.group.engine' },
  { id: 'brake', labelKey: 'catalog.group.brake' },
  { id: 'suspension', labelKey: 'catalog.group.suspension' },
  { id: 'steering', labelKey: 'catalog.group.steering' },
  { id: 'electrical', labelKey: 'catalog.group.electrical' },
  { id: 'ac', labelKey: 'catalog.group.ac' },
  { id: 'radiator', labelKey: 'catalog.group.radiator' },
  { id: 'tinkering', labelKey: 'catalog.group.tinkering' },
  { id: 'general_checkup', labelKey: 'catalog.group.general_checkup' },
  { id: 'clutch_transmission', labelKey: 'catalog.group.clutch_transmission' },
  { id: 'wheel', labelKey: 'catalog.group.wheel' },
  { id: 'doors', labelKey: 'catalog.group.doors' },
  { id: 'body', labelKey: 'catalog.group.body' },
  { id: 'exhaust', labelKey: 'catalog.group.exhaust' },
  { id: 'timing_belt', labelKey: 'catalog.group.timing_belt' },
  { id: 'other', labelKey: 'catalog.group.other' },
]

export const CATALOG_GROUP_IDS = CATALOG_GROUPS.map((group) => group.id)

function slug(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
}

// [name, group, category, aliases?]
// category is the accounting group on the bill line: spares, labour, machineries.
const RAW_CATALOG = [
  // ---------- Engine ----------
  ['Engine Oil', 'engine', 'spares'],
  ['Engine Oil Top Up', 'engine', 'spares'],
  ['Engine Oil Replace', 'engine', 'labour', ['Engine Oil REP']],
  ['Engine Oil Filter', 'engine', 'spares'],
  ['Engine Oil Filter Replace', 'engine', 'labour', ['Engine Oil Filter REP', 'Engine Oil Filter Rrplace']],
  ['Oil Filter', 'engine', 'spares'],
  ['Oil Filter Leak, Oil Sump', 'engine', 'labour'],
  ['Oil Sump Packing', 'engine', 'spares', ['Sump Packing']],
  ['Oil Seal Full Set Paste', 'engine', 'spares', ['Oil Seal Full set past']],
  ['Oil Cooler Hoses', 'engine', 'spares', ['Oil Coller Hoses']],
  ['Oil Pressure Switch Leak', 'engine', 'labour'],
  ['Engine Coolant Green', 'engine', 'spares'],
  ['Engine Coolant Red', 'engine', 'spares'],
  ['Coolant', 'engine', 'spares', ['Coolent']],
  ['Coolant Top Up', 'engine', 'spares'],
  ['Air Filter', 'engine', 'spares'],
  ['Air Filter Clean', 'engine', 'labour'],
  ['Air Filter Replace', 'engine', 'labour'],
  ['Diesel Filter', 'engine', 'spares'],
  ['Fuel Filter', 'engine', 'spares'],
  ['Spark Plugs', 'engine', 'spares', ['Spark plugs']],
  ['Spark Plug (Or) Injector', 'engine', 'spares'],
  ['Spark Plugs Clean', 'engine', 'labour'],
  ['Spark Plugs Replace', 'engine', 'labour', ['Spark plugs, REP']],
  ['Carburetor - Needle Jet Blockage', 'engine', 'labour', ['Carburetor-needle jet Blockage']],
  ['Idle Speed & Idle Mixture', 'engine', 'labour'],
  ['Idle RPM with A/C On', 'engine', 'labour'],
  ['Ignition Timing - Idle RPM', 'engine', 'labour'],
  ['Ignition Coil', 'engine', 'spares'],
  ['Point & Condenser', 'engine', 'spares'],
  ['Distributor Earth Wire Loose Contact', 'engine', 'labour'],
  ['Distributor Oil Leak', 'engine', 'labour'],
  ['Slow Speed Jet', 'engine', 'spares', ['Slowspeed jet']],
  ['Spray Nozzle', 'engine', 'spares'],
  ['Scanning ECM (Engine)', 'engine', 'labour', ['Scanning Ecm (ENGINE)']],
  ['Engine Bed', 'engine', 'spares'],
  ['Engine Bolts', 'engine', 'spares'],
  ['Engine Mounting', 'engine', 'spares'],
  ['Engine Front End Leak', 'engine', 'labour', ['Eng.Ft.End leak']],
  ['Engine Rear End Leak', 'engine', 'labour', ['Eng.Rr.End leak']],
  ['Oil Leak', 'engine', 'labour', ['OIL LEAK']],
  ['Engine Head H/O', 'engine', 'labour', ['ENGINE,HEAD H/O']],
  ['Valve Door Packing', 'engine', 'spares'],
  ['H.T. Lead Resistance', 'engine', 'labour'],
  ['Petrol', 'engine', 'spares'],
  ['Petrol Tank Leak New', 'engine', 'labour', ['Petrol Tank Leake NEW']],
  ['Petrol Tank Hose Main', 'engine', 'spares'],
  ['Petrol Tank Cap, Fuel Lines & Connections', 'engine', 'spares', ['Fuel Tankcap,Fuel lines&Connections']],
  ['Fuel Pump Clean', 'engine', 'labour'],
  ['Fuel Pump Motor', 'engine', 'spares'],
  ['Fuel Pump Relay', 'engine', 'spares', ['Fuel Pump Realy']],
  ['Fuel Pump', 'engine', 'spares', ['Fulpump']],
  ['By-Pass Hose', 'engine', 'spares', ['Pypas hose']],
  ['Return Hose', 'engine', 'spares', ['Retten hose']],
  ['Alternator Belt Adjust', 'engine', 'labour', ['Alternator Belt, Adjest']],
  ['Clamp Bracket', 'engine', 'spares'],
  ['Ducky Door T/P', 'tinkering', 'labour'],

  // ---------- Brake ----------
  ['Brake Oil', 'brake', 'spares', ['Brake Fluid', 'Brake Flued', 'Break Oil', 'BRAKE Fluid', 'Brake Flued;']],
  ['Brake Pads', 'brake', 'spares', ['Brake Pad', 'Brake / Pads', 'BREAK Pad', 'BRAKE Pad']],
  ['Brake Pad Front', 'brake', 'spares', ['Break Pad Front']],
  ['Brake Shoes', 'brake', 'spares', ['Brake Shous']],
  ['Brake Discs / Pads / Drums Shoes', 'brake', 'spares', ['Brake Discs/pads/Drums shoes']],
  ['Brake Front Rotor Assembly', 'brake', 'spares', ['Brake, Front, Rotor Assemble']],
  ['Brake Rear Shoes', 'brake', 'spares', ['Brake, Reare Shoes']],
  ['Brake Caliper Assembly Fitting Charge', 'brake', 'labour'],
  ['Brake Caliper Assembly Service', 'brake', 'labour', ['Brake Caliper Assembly ,Service']],
  ['Brake Caliper Pin', 'brake', 'spares', ['Brake Caliper, Pin']],
  ['Brake Dragging / Pulling', 'brake', 'labour'],
  ['Brake Hoses / Pipes', 'brake', 'spares'],
  ['Brake Pedal', 'brake', 'labour'],
  ['Brake Wheel Cylinder Kit LHS', 'brake', 'spares', ['Brake wheel slender kit LHS']],
  ['Brake Wheel Cylinder Assembly', 'brake', 'spares', ['Wheel Sylinder Assemble', 'Brake Wheei Sylinder Assemble', 'Wheels Clinder Assembly']],
  ['Brake Overall', 'brake', 'labour', ['Break overall']],
  ['Brake Light Sensor Service', 'brake', 'labour', ['Brake Light Sencer Service']],
  ['Parking Brake Lever / Cable', 'brake', 'spares'],
  ['Pedal Pulsation', 'brake', 'labour'],
  ['Brake Pads Service', 'brake', 'labour', ['Brake / Pads , Service', 'Brake / Pads, service']],

  // ---------- Suspension ----------
  ['Shock Absorber', 'suspension', 'spares'],
  ['Shock Absorber (4 No, Bush Kit)', 'suspension', 'spares', ['Shock Absorber,4NO,Bush kit']],
  ['Shock Absorber LH', 'suspension', 'spares'],
  ['Rear Shock Absorber', 'suspension', 'spares', ['Reare Shock Absorber']],
  ['Dicky Door Shock Absorber (2)', 'suspension', 'spares', ['Dicky Door shock absorber,2']],
  ['Suspension Strut', 'suspension', 'spares'],
  ['Suspension Strut (2)', 'suspension', 'spares', ['Suspension Strut 2']],
  ['Suspension Arms & Knuckle Supports', 'suspension', 'spares', ['Suspension arms & Knucle supports']],
  ['Lower Arm L/H', 'suspension', 'spares'],
  ['Lower Arm R/H', 'suspension', 'spares'],
  ['Rear Spring', 'suspension', 'spares'],
  ['Stabilizer Bar Bushes', 'suspension', 'spares', ['Stabilizer bar bushes']],
  ['Tension Rods', 'suspension', 'spares'],
  ['Front Stud Assembly L/H', 'suspension', 'spares'],
  ['Front Stud Assembly R/H', 'suspension', 'spares'],
  ['Rear Stud Assembly (2)', 'suspension', 'spares', ['Reare Stud Assemble; N0;2']],
  ['Link Rod', 'suspension', 'spares', ['Link Road']],
  ['Link Rod Assembly', 'suspension', 'spares', ['Link Road Assemble']],
  ['Ball Joint', 'suspension', 'spares'],
  ['Front Suspension Bolt & Nut', 'suspension', 'spares', ['Fr Suspension Boldont']],
  ['Suspension Kit', 'suspension', 'spares'],
  ['Wheel Alignment', 'suspension', 'labour', ['Weel Alinment', 'Wheel Alingent Ment']],
  ['Wheel Alignment & Balance', 'suspension', 'labour', ['Wheel Alenment, Balans']],

  // ---------- Steering ----------
  ['Steering Gear Box', 'steering', 'spares', ['Stearing Gear Box']],
  ['Steering Box Assembly Service', 'steering', 'labour', ['Stearing BOX Assemble, service']],
  ['Steering Box O/H Service', 'steering', 'labour', ['Stearing Box O/H  Service']],
  ['Steering Wheel', 'steering', 'spares'],
  ['Steering Ball Joint LHS', 'steering', 'spares', ['Stearing ball joint LHS']],
  ['Steering Bearing', 'steering', 'spares', ['Stearing bearing']],
  ['Steering Box Tie Rod LHS', 'steering', 'spares', ['Stearing Box tie rod LHS']],
  ['Steering Rack Bush', 'steering', 'spares', ['Stearing rack bush']],
  ['Steering Pump Service', 'steering', 'labour', ['Stearing Pump service']],
  ['Power Steering Oil', 'steering', 'spares', ['Power Stearing Oil']],
  ['Power Steering Top Up', 'steering', 'spares', ['Break Oil,Power Stearing  Top Up', 'Power Stearing Top Up']],
  ['Tie Rod End & Ball Joint', 'steering', 'spares', ['String Tie Rod End', 'String Tie Rod End And Ball Joint']],
  ['Tie Rod End & Ball Joint Assembly', 'steering', 'spares', ['String Tie Rod End And Ball Joint, Assemble', 'String Tie Rod End And Ball Joint,']],
  ['Idler Arm Bushes', 'steering', 'spares', ['Idler arm bushes']],
  ['All Rods Arms - Tie Rods', 'steering', 'spares'],

  // ---------- Electrical ----------
  ['Electrical Service', 'electrical', 'labour'],
  ['Electrical (Sensor)', 'electrical', 'spares', ['Electrical (SENSOR)', 'Electrical (SENSOR) service']],
  ['Electrical System', 'electrical', 'labour', ['Electrol  Sestem']],
  ['Electrical Work Full Scanning', 'electrical', 'labour'],
  ['Alternator Condition', 'electrical', 'labour'],
  ['Alternator', 'electrical', 'spares'],
  ['Dynamo Service', 'electrical', 'labour'],
  ['Dynamo Service / Regulator', 'electrical', 'labour'],
  ['Dynamo Belt', 'electrical', 'spares'],
  ['Rectifier, Brush Holder, Bearing', 'electrical', 'spares', ['Rectifer,Brush, Holder,Bearing', 'Rectifier,Brush Holder,Bearing']],
  ['Brush Holder', 'electrical', 'spares'],
  ['Regulator Assembly', 'electrical', 'spares'],
  ['Regulator, Rectifier, Brush Holder, Bearing', 'electrical', 'spares', ['Regulator,Rectifier,Brush Holder,Bearing']],
  ['Regulator, Rectifier', 'electrical', 'spares', ['Regulator ,Rectifier.']],
  ['Brush Holder, Bearing Set', 'electrical', 'spares', ['Brush Holder, Bearing set']],
  ['Self Motor', 'electrical', 'spares'],
  ['Starter Motor Condition', 'electrical', 'labour', ['Starter Motor condition']],
  ['Solenoid Switch', 'electrical', 'spares', ['Solinoid Switch']],
  ['Battery Condition - Clamp & Nuts', 'electrical', 'labour', ['Battery condition - Clamp & Nuts']],
  ['Battery Charge', 'electrical', 'labour', ['Batery Charge', 'Battery , Charge']],
  ['Battery Terminal', 'electrical', 'spares'],
  ['Battery Weak - Replacement Recommended Soon', 'electrical', 'labour', ['Battery For Weak Replacement Recommended Soon']],
  ['Fuses', 'electrical', 'spares'],
  ['Fuses / Bulbs', 'electrical', 'spares'],
  ['Electric Fuse', 'electrical', 'spares'],
  ['H/L Bulb', 'electrical', 'spares', ['H/L BULB']],
  ['H/L Bulb (2)', 'electrical', 'spares', ['H/L BULB 2', 'H/L Bulb 2']],
  ['Head Lamp Assembly', 'electrical', 'spares', ['H/L Assemble LHS', 'Head Lamp Assemble']],
  ['LHS Head Light Assembly', 'electrical', 'spares', ['LHS Heads Light Assembly']],
  ['Tail Lamp Assembly', 'electrical', 'spares', ['Tail lamp Assembly', 'Tail Lamp Assemble']],
  ['Tail Lamp Assembly with Bulb', 'electrical', 'spares', ['Tail Lamp Assembly With Bulb']],
  ['Lighting System', 'electrical', 'labour'],
  ['Check Hazard', 'electrical', 'labour'],
  ['Reverse Horn', 'electrical', 'spares'],
  ['Electric Horn', 'electrical', 'spares'],
  ['Flasher Unit', 'electrical', 'spares', ['Flaser Unit']],
  ['Remote System', 'electrical', 'labour', ['Remot sestem']],
  ['Lock Service', 'electrical', 'labour'],
  ['All Door Lock Set (No 4)', 'electrical', 'spares', ['All Door Lock Set  no 4']],
  ['Wiper Blade', 'electrical', 'spares', ['Wipper Blade', 'Wipper Blade', 'Wiper Blades', 'Wipper Blades']],
  ['Wiper Motor Service', 'electrical', 'labour', ['Wipper,Motor Service']],
  ['Radio Antenna', 'electrical', 'spares'],
  ['Bonnet Spray Knob', 'electrical', 'spares', ['Boonet Spry knob']],
  ['Sensor, Main Fuse, Relay', 'electrical', 'spares'],
  ['Main Relay', 'electrical', 'spares', ['Main Realy']],
  ['ECM Relay', 'electrical', 'spares', ['ECM Realy']],
  ['Fan Relay', 'electrical', 'spares', ['Fan Realy']],
  ['Door Wire Replace', 'electrical', 'labour', ['Door Wire  Replace,']],

  // ---------- Air conditioner ----------
  ['A/C Performance - Gas', 'ac', 'labour', ['A/C Performance-Gas', 'A.C performance-Gas']],
  ['A/C Performance - Gas Leak', 'ac', 'labour', ['A/C Performance-Gas leak', 'A.C performance-Gas leak']],
  ['A/C Compressor Oil', 'ac', 'spares'],
  ['A/C Cooling Coil', 'ac', 'spares'],
  ['A/C Gas', 'ac', 'spares'],
  ['A/C Orin Kit', 'ac', 'spares', ['A/C Oring Kit', 'A/C O-Ring Kit', 'A/C Orin Kit']],
  ['A/C Service Charge', 'ac', 'labour'],
  ['A/C Switch, Wire', 'ac', 'spares', ['A/C  Switch, wire']],
  ['A/C Compressor Service', 'ac', 'labour', ['A/C Compresser service']],
  ['A/C Compressor Kit', 'ac', 'spares', ['Compresser.kit']],
  ['A/C Oil', 'ac', 'spares', ['A/C , Oil']],
  ['A/C Hose', 'ac', 'spares', ['A/c Hos']],
  ['A/C Main Hose', 'ac', 'spares', ['A/C Min hose']],
  ['A/C Drier', 'ac', 'spares'],
  ['A/C Filter', 'ac', 'spares', ['A/C, Filter']],
  ['A/C Filter Replace', 'ac', 'labour', ['A/C, Filter; REP', 'A/C, Filter Replace']],
  ['A/C Belt', 'ac', 'spares', ['A/C, Belt']],
  ['A/C Belt Adjust', 'ac', 'labour', ['A/C, Belt, Adjest']],
  ['A/C Belt Replace', 'ac', 'labour', ['A/C, Belt;REP']],
  ['Cooling Coil for Dust', 'ac', 'labour'],
  ['Cooling Coil for Dust (Oil), Relay', 'ac', 'labour'],
  ['Condenser Delay', 'ac', 'labour'],
  ['Condenser Wire Loose Contact', 'ac', 'labour'],
  ['Tighten Compressor Mounting Bolts', 'ac', 'labour', ['Tighten Compressor-Mounting Bolts']],
  ['Check Belt Tensions', 'ac', 'labour'],
  ['F.I.C.D. Working Condition', 'ac', 'labour'],
  ['Check A.C RPM', 'ac', 'labour', ['Check A.C.RPM']],

  // ---------- Radiator / cooling ----------
  ['Radiator Service', 'radiator', 'labour'],
  ['Radiator Fan Run', 'radiator', 'labour'],
  ['Check Radiator Leak', 'radiator', 'labour'],
  ['Radiator Fan Relay', 'radiator', 'spares', ['Radater fan relay']],
  ['Radiator Welding', 'radiator', 'labour', ['Radater Welding']],
  ['By-Pass Elbow', 'radiator', 'spares'],
  ['By-Pass Elbow Packing', 'radiator', 'spares', ['By-Pass Elbow,Packing']],
  ['Bottom Hose', 'radiator', 'spares'],
  ['Top Hose', 'radiator', 'spares', ['Hose.Top']],
  ['Top Hose Clip', 'radiator', 'spares', ['Hose.Top,Clip']],
  ['Cooling System Hoses & Joints', 'radiator', 'spares', ['Cooling System Hoses &']],
  ['Water Pump Assembly', 'radiator', 'spares', ['Water Pump ,Assemble', 'Watter Pump']],
  ['Water Pump Packing, Paste', 'radiator', 'spares', ['Water Pump ,Packing  ,Past']],
  ['Water Pump Belt', 'radiator', 'spares', ['Watter Pump Belt']],
  ['Water Pump Drive Belt', 'radiator', 'spares'],

  // ---------- Timing belt ----------
  ['Timing Belt Set', 'timing_belt', 'spares', ['Timing belt set', 'Timing belt set, 2', 'Timing belt set, 1']],
  ['Idler Bearing', 'timing_belt', 'spares', ['Idler Bearing,2', 'Idler Bearing,1']],
  ['Timing Tensioner Bearing', 'timing_belt', 'spares', ['Timing Tencener Bearing', 'Timing Tencener Bearing,1']],

  // ---------- Clutch / transmission ----------
  ['Clutch Plate / Clutch Cover Assembly', 'clutch_transmission', 'spares', ['Clutch Plate/Clutch Cover Assembly']],
  ['Clutch Release Assembly / Release Bearing', 'clutch_transmission', 'spares', ['Clutch Release Amply/Release Bearing', 'Clutch Release Armply']],
  ['Release Bearing', 'clutch_transmission', 'spares'],
  ['Clutch Slipping', 'clutch_transmission', 'labour'],
  ['Clutch Pedal Play', 'clutch_transmission', 'labour'],
  ['Clutch Slipping, Fly Wheel Bearing', 'clutch_transmission', 'labour'],
  ['Clutch Cable', 'clutch_transmission', 'spares'],
  ['Cable Ease Up', 'clutch_transmission', 'labour'],
  ['Gear Box Bed', 'clutch_transmission', 'spares'],
  ['Gear Oil', 'clutch_transmission', 'spares', ['Geare oil', 'Geare Oil', 'Geare oil; RP', 'Geare oil, RP']],
  ['Gear Oil Top Up', 'clutch_transmission', 'spares', ['Geare Oil,Top Up']],
  ['Gear Oil Replace', 'clutch_transmission', 'labour'],
  ['Gear Rod Bush Kit', 'clutch_transmission', 'spares', ['Gear Rod,Bush Kit']],
  ['Gear Shifter Oil Seal Leak', 'clutch_transmission', 'labour'],
  ['Differential Oil', 'clutch_transmission', 'spares', ['Diffrencel oil', 'Geare oil, Diffrencel oil']],
  ['Drive Shaft Boot RH/LH', 'clutch_transmission', 'spares', ['Drive Shalt boot RH/LH']],
  ['Drive Shaft RH/LH', 'clutch_transmission', 'spares', ['Drive Shalt RH/LH', 'R/H Drishaft']],

  // ---------- Wheel ----------
  ['Tyre Rotation', 'wheel', 'labour'],
  ['Tyre Condition / Rotation', 'wheel', 'labour'],
  ['Wheels Nuts / Bolts', 'wheel', 'spares', ['Wheels Nuts /Bolts', 'Wheels -Nuts/Bolts', 'Wheels Nuts/Bolts']],
  ['Tyre Check Up', 'wheel', 'labour', ['All Tyer Ch UP']],
  ['Ft Wheel Hub Bearing', 'wheel', 'spares', ['Ft.Wheel Hub Bearing', 'Ft Wheel Hub Bearing']],
  ['RR Wheel Bearing', 'wheel', 'spares', ['RR Wheel Bearing', 'RR.Wheel Bearing']],
  ['Front Wheel Bearing Service', 'wheel', 'labour', ['Front, Wheel Bearing  Service']],
  ['Rear Wheel Bearing Service', 'wheel', 'labour', ['Reare Wheel Bearing Service']],
  ['Rear Wheel Hub Bearing LHS', 'wheel', 'spares', ['ReareWheel Hub Bearing  LHS']],
  ['Rear Wheel Hub Bearing RHS', 'wheel', 'spares', ['ReareWheel Hub Bearing  RHS']],
  ['Wheel Bearing Assembly Set', 'wheel', 'spares', ['Wheel Bearing.  Assemble set']],
  ['W/A, W/B', 'wheel', 'labour'],
  ['Oil Seal', 'wheel', 'spares'],
  ['Grease', 'wheel', 'spares'],

  // ---------- Doors ----------
  ['All Door Rubber', 'doors', 'spares'],
  ['Bonnet Rubber', 'doors', 'spares'],
  ['All Doors Locks Operation W/Key', 'doors', 'labour', ['All doors locks operation W/Key']],
  ['Door and Rubber, Glass Bedding', 'doors', 'spares'],
  ['Door Gaps / Rattling', 'doors', 'labour'],
  ['Door Power Window System', 'doors', 'labour'],
  ['Door, Center Lock System', 'doors', 'labour', ['Door,center lock system']],
  ['Back Door Trunk Lid Operation', 'doors', 'labour', ['Back door trunklid operation']],
  ['LHS Front Door Lock', 'doors', 'spares'],
  ['RHS Rear Door Lock', 'doors', 'spares', ['RHS,Reare Door Lock']],
  ['Center Lock Operation & RC Regulator Assembly', 'doors', 'labour', ['Center Locks Operation,Rc Regulator Assam', 'Rhs, Door Regulator Assemble']],
  ['RHS Front Door', 'doors', 'spares'],
  ['Rear Door and Quarter Panel', 'doors', 'spares', ['Reare Door And Quarter Panel']],

  // ---------- Body / glass ----------
  ['Front Bumper', 'body', 'spares'],
  ['Rear Bumper', 'body', 'spares', ['Reare Bumper', 'Reare bumper']],
  ['Front Glass', 'body', 'spares', ['Frent Glas', 'Front Glas']],
  ['Front Glass Assembly', 'body', 'spares'],
  ['Glass Paste', 'body', 'spares', ['Glass Past']],
  ['Glass Inner Beading', 'body', 'spares', ['Glass Inner Beding']],
  ['Inner Beading', 'body', 'spares', ['Inner Beding']],
  ['Mud Flap', 'body', 'spares', ['Mud Plof', 'Mud Flop']],
  ['All Door Emblem Set', 'body', 'spares'],
  ['Floor Mat', 'body', 'spares', ['Flor Mat']],
  ['Mirror', 'body', 'spares'],
  ['RHS Mirror Assembly', 'body', 'spares', ['RHS, Mirror Assemble']],
  ['Bonnet Lock Set, Cable', 'body', 'spares', ['Boonet Lock Set, Cable']],
  ['Bonnet Hinges (2)', 'body', 'spares', ['Boonet Incheses 2']],
  ['Bonnet Frame T', 'body', 'labour', ['Boonet Fram, T']],
  ['Head Lamp Panel T', 'body', 'labour', ['Head Lamp  panal,   T']],
  ['Bumper Bracket (1)', 'body', 'spares', ['Bumper Braket, 1,']],
  ['Bumper Corner Lock Set (2)', 'body', 'spares'],
  ['Front Bonnet Assembly', 'body', 'spares', ['Front Boonet Assemble']],
  ['Quarter Panel', 'body', 'spares'],
  ['Right Side Door Channel Rubber and Paste', 'body', 'spares', ['Right Side Door Channel Rubber And Past']],
  ['Seat Lock', 'body', 'spares'],
  ['Armchair', 'body', 'spares'],

  // ---------- Tinkering / painting ----------
  ['Full T/P, Bumper to Bumper Work', 'tinkering', 'labour', ['Full T/P,Bumper to Bumper,Work']],
  ['Full Body Tinkering, Painting', 'tinkering', 'labour', ['Full Body Tinkring, painting']],
  ['Top Body T/P', 'tinkering', 'labour'],
  ['Front Bumper T/P', 'tinkering', 'labour', ['Frent Bumper T/P', 'Front,Bumper T/P', 'T/P Front Bumper', 'T/P,   Front Bumper']],
  ['Rear Bumper T/P', 'tinkering', 'labour', ['Reare Bumper T/P', 'Reare BumperT/P', 'T/P,    Reare Bumper', 'T/P,Bumper ,Work Reare']],
  ['Bonnet T/P', 'tinkering', 'labour'],
  ['Front Door T/P - RHS', 'tinkering', 'labour', ['Front Door T/P  -R H S']],
  ['Front Door T/P - LHS', 'tinkering', 'labour', ['Front Door T/P  -L H S']],
  ['Rear Door T/P - RHS', 'tinkering', 'labour', ['Reare Door T/p-R H S']],
  ['Rear Door T/P - LHS', 'tinkering', 'labour', ['Reare Door T/p-L H S']],
  ['Dicky Door T/P', 'tinkering', 'labour', ['Dicky Door T/p']],
  ['RHS Door T/P', 'tinkering', 'labour', ['RHS, Door T/P']],
  ['RHS Rear Door T/P', 'tinkering', 'labour', ['RHS Reare Door T/P', 'RHS, Reare Door,T/P', 'LHS Rear Door Top t/p']],
  ['RHS Fender T/P', 'tinkering', 'labour', ['RHS, Fender T/P']],
  ['Fender T/P', 'tinkering', 'labour'],
  ['Fender Lining LHS', 'tinkering', 'spares'],
  ['Fender Lining RHS', 'tinkering', 'spares'],
  ['LHS Quarter Panel T/P', 'tinkering', 'labour', ['LHS quarter panels t/p', 'LHS Quarter panal,T/p']],
  ['Rear Quarter Panel T/P', 'tinkering', 'labour', ['Reare  Quarter Panel T/P']],
  ['Rear Dicky Panel T/P', 'tinkering', 'labour', ['Reare  Dick panel T/P']],
  ['LHS Door Panel T/P', 'tinkering', 'labour', ['LHS Door panal,T/p', 'LHS Door t/p', 'LHS Door T/P']],
  ['LHS Running Board T/P', 'tinkering', 'labour', ['LHS Running board .T/P']],
  ['Tinkering / Painting', 'tinkering', 'labour', ['Tinkiring Painting', 'TINKRING/PAINTING']],
  ['Full Rubbing Polish', 'tinkering', 'labour'],
  ['Outer Touch Work', 'tinkering', 'labour'],
  ['Welding', 'tinkering', 'labour'],
  ['Door Welding RHS', 'tinkering', 'labour', ['Weldind Door Rhs']],
  ['Chassis Welding', 'tinkering', 'labour', ['Chase Welding']],
  ['Chassis Bolt (16)', 'tinkering', 'spares', ['Chease Bold ,16']],

  // ---------- Exhaust ----------
  ['Exhaust Leak / Abnormal Noise', 'exhaust', 'labour', ['Leak / Abnormal Noise']],
  ['Exhaust Vibration / Silencer Beds', 'exhaust', 'labour', ['Vibration / Silencer beds']],
  ['Silencer, Rear Assembly', 'exhaust', 'spares', ['Silencer , Reare Assembly']],

  // ---------- General check-up / wash ----------
  ['General Check-up', 'general_checkup', 'labour', ['GENERAL CHECK UP']],
  ['All General Check Up', 'general_checkup', 'labour', ['ALL GENDERAL CH UP']],
  ['All Oil Check Up', 'general_checkup', 'labour', ['All Oil check up']],
  ['All Light Check Up', 'general_checkup', 'labour', ['ALL Light Check up', 'All Light Ch UP']],
  ['All Suspension Check Up', 'general_checkup', 'labour', ['All Suspension check up']],
  ['All Brake Check Up', 'general_checkup', 'labour', ['All Brake Ch UP']],
  ['All Engine Check Up', 'general_checkup', 'labour', ['All,  Engine,  Ch  Up']],
  ['Cooling System Check Up', 'general_checkup', 'labour', ['Cooling System Ch Up']],
  ['All Tyre Check Up', 'general_checkup', 'labour', ['All Tyer Ch UP']],
  ['Check All Hoses - Joints Tightens', 'general_checkup', 'labour', ['Check All Hoses-Joints Tightens']],
  ['Test Trial Drive', 'general_checkup', 'labour'],
  ['Long Distance Check Up', 'general_checkup', 'labour', ['LOING DISTENCE CH UP']],
  ['Suspension Condition Weak - Replacement Recommended Soon', 'general_checkup', 'labour'],
  ['Water Wash', 'general_checkup', 'labour'],
  ['Water Wash (Grease Packing)', 'general_checkup', 'labour', ['Water wash(Griece packing)', 'Water wash(Geeres,  packing)', 'Water wash(Greece packing)', 'Water wash(Grees  packing)']],
  ['Full Service Charge', 'general_checkup', 'labour', ['Full service charge', 'Full Service Charge']],
  ['KM Service Charge', 'general_checkup', 'labour', ['KM/Service charge']],
  ['Service Charge', 'general_checkup', 'labour'],

  // ---------- Other ----------
  ['Bearing', 'other', 'spares'],
  ['Cyclone', 'other', 'spares'],
  ['Kodi Post', 'other', 'spares'],
  ['Machineries Latch Work', 'other', 'machineries'],
  ['Leth Work', 'other', 'machineries', ['Lathe Work']],
  ['Towing', 'other', 'labour'],
]

export const DEFAULT_SERVICE_CATALOG = RAW_CATALOG.map(([name, group, category, aliases], index) => ({
  id: `cat_${slug(name)}_${index + 1}`,
  name,
  group,
  category,
  aliases: Array.isArray(aliases) ? aliases : [],
  defaultPrice: '',
  taxPercent: '',
  active: true,
}))

function emptyLine(description, category) {
  return { description, category, qty: 1, defaultPrice: '', taxPercent: '' }
}

function pkg(id, name, group, groups) {
  return {
    id,
    name,
    group,
    active: true,
    groups: groups.map(([heading, lines]) => ({
      heading,
      lines: lines.map(([description, category]) => emptyLine(description, category)),
    })),
  }
}

// Packages reviewed from Sheet 3, Sheet 5 and Sheet 6 (and the brake/clutch
// blocks of Sheet 5). Sheet 5 repeats headings and mixes blocks; each package
// below lists the lines that belong to that job. Notes such as "Jop Extended
// Additional Work Required" are left out because they are not billable lines.
export const DEFAULT_SERVICE_PACKAGES = [
  pkg('pkg_engine_full', 'Engine Full Service', 'engine', [
    [
      'ENGINE: Full Service',
      [
        ['Engine Oil', 'spares'],
        ['Engine Oil Filter', 'spares'],
        ['Coolant', 'spares'],
        ['Gear Oil', 'spares'],
        ['Spark Plugs, Clean', 'labour'],
        ['Air Filter', 'spares'],
        ['A/C Filter', 'spares'],
        ['A/C Belt, Adjust', 'labour'],
        ['Alternator Belt, Adjust', 'labour'],
        ['Water Wash (Grease Packing)', 'labour'],
        ['All Remove And Refix Charge', 'labour'],
      ],
    ],
  ]),

  pkg('pkg_engine_replace', 'Engine Full Service - Replace', 'engine', [
    [
      'ENGINE: Full Service',
      [
        ['Engine Oil Replace', 'labour'],
        ['Engine Oil Filter Replace', 'labour'],
        ['Coolant', 'spares'],
        ['Gear Oil Replace', 'labour'],
        ['Spark Plugs Replace', 'labour'],
        ['Air Filter Replace', 'labour'],
        ['A/C Filter Replace', 'labour'],
        ['A/C Belt Replace', 'labour'],
        ['Alternator Belt Replace', 'labour'],
        ['Water Wash (Grease Packing)', 'labour'],
        ['All Remove And Refix Charge', 'labour'],
      ],
    ],
  ]),

  pkg('pkg_brake_full', 'Brake Full Service', 'brake', [
    [
      'BRAKE: Full Service',
      [
        ['Brake Pads Service', 'labour'],
        ['Brake Caliper Pin', 'spares'],
        ['Brake Front Rotor Assembly Service', 'labour'],
        ['Brake Rear Shoes Service', 'labour'],
        ['Brake Oil', 'spares'],
        ['Wheel Cylinder Assembly', 'spares'],
        ['Front Wheel Bearing Service', 'labour'],
        ['Rear Wheel Bearing Service', 'labour'],
        ['Water Wash (Grease Packing)', 'labour'],
      ],
    ],
  ]),

  pkg('pkg_kilometre', 'Kilometre Service', 'general_checkup', [
    [
      'ENGINE: Full Service',
      [
        ['Engine Oil', 'spares'],
        ['Engine Oil Filter', 'spares'],
        ['Coolant', 'spares'],
        ['Air Filter', 'spares'],
        ['A/C Filter', 'spares'],
        ['A/C Belt Adjust', 'labour'],
        ['Alternator Belt Adjust', 'labour'],
        ['Water Wash (Grease Packing)', 'labour'],
        ['All Remove And Refix Charge', 'labour'],
      ],
    ],
    [
      'BRAKE: Full Service',
      [
        ['Brake Pads Service', 'labour'],
        ['Brake Caliper Pin', 'spares'],
        ['Brake Front Rotor Assembly Service', 'labour'],
        ['Brake Rear Shoes Service', 'labour'],
        ['Brake Oil', 'spares'],
        ['Front Wheel Bearing Service', 'labour'],
        ['Rear Wheel Bearing Service', 'labour'],
      ],
    ],
    [
      'FT. & RR. SUSPENSION',
      [
        ['Steering Gear Box', 'spares'],
        ['Tie Rod End & Ball Joint', 'spares'],
        ['Lower Arm L/H & R/H (No 2)', 'spares'],
        ['Suspension Arms & Knuckle Supports', 'spares'],
        ['Rear Stud Assembly (No 2)', 'spares'],
        ['Front Stud Assembly (No 2)', 'spares'],
        ['Wheel Alignment & Balance', 'labour'],
      ],
    ],
    [
      'AIR CONDITIONED',
      [
        ['A/C Cooling Coil', 'spares'],
        ['A/C Gas', 'spares'],
        ['A/C Compressor Oil', 'spares'],
      ],
    ],
  ]),

  pkg('pkg_general_checkup', 'General Check-up', 'general_checkup', [
    [
      'GENERAL CHECK UP',
      [
        ['All Oil Check Up', 'labour'],
        ['All Light Check Up', 'labour'],
        ['All Suspension Check Up', 'labour'],
        ['Test Trial Drive', 'labour'],
      ],
    ],
  ]),

  pkg('pkg_clutch_full', 'Clutch / Transmission Full Service', 'clutch_transmission', [
    [
      'CLUTCH / TRANSMISSION: Full Service',
      [
        ['Clutch Plate / Clutch Cover Assembly', 'spares'],
        ['Clutch Release Assembly / Release Bearing', 'spares'],
        ['Clutch Slipping, Fly Wheel Bearing', 'labour'],
      ],
    ],
  ]),

  pkg('pkg_suspension_full', 'Suspension & Steering Full Service', 'suspension', [
    [
      'FT. & RR. SUSPENSION',
      [
        ['Steering Gear Box', 'spares'],
        ['Tie Rod End & Ball Joint', 'spares'],
        ['Lower Arm L/H & R/H (No 2)', 'spares'],
        ['Suspension Arms & Knuckle Supports', 'spares'],
        ['Rear Stud Assembly (No 2)', 'spares'],
        ['Front Stud Assembly (No 2)', 'spares'],
        ['Wheel Alignment & Balance', 'labour'],
      ],
    ],
  ]),

  pkg('pkg_tinkering_rhs', 'Tinkering / Painting - RHS', 'tinkering', [
    [
      'TINKERING / PAINTING',
      [
        ['RHS Door T/P', 'labour'],
        ['RHS Fender T/P', 'labour'],
        ['RHS Rear Door T/P', 'labour'],
        ['Front Bumper T/P', 'labour'],
        ['RHS Mirror Assembly', 'spares'],
        ['Full Rubbing Polish', 'labour'],
        ['Outer Touch Work', 'labour'],
      ],
    ],
  ]),

  pkg('pkg_electrical_ac', 'Electrical & A/C Full Service', 'electrical', [
    [
      'ELECTRICAL',
      [
        ['Self Motor', 'spares'],
        ['Rectifier, Brush Holder, Bearing', 'spares'],
        ['Solenoid Switch', 'spares'],
        ['Dynamo Service', 'labour'],
        ['Regulator, Rectifier', 'spares'],
        ['Brush Holder, Bearing Set', 'spares'],
        ['Electric Fuse', 'spares'],
        ['Battery Charge', 'labour'],
      ],
    ],
    [
      'AIR CONDITIONED',
      [
        ['A/C Cooling Coil', 'spares'],
        ['A/C Gas', 'spares'],
        ['A/C Compressor Oil', 'spares'],
      ],
    ],
  ]),

  pkg('pkg_long_distance', 'Long Distance Check-up', 'general_checkup', [
    [
      'LONG DISTANCE CHECK UP',
      [
        ['All General Check Up', 'labour'],
        ['All Engine Check Up', 'labour'],
        ['Cooling System Check Up', 'labour'],
        ['All Brake Check Up', 'labour'],
        ['All Tyre Check Up', 'labour'],
        ['All Light Check Up', 'labour'],
        ['Battery For Weak - Replacement Recommended Soon', 'labour'],
        ['Suspension Condition Weak - Replacement Recommended Soon', 'labour'],
      ],
    ],
  ]),
]
