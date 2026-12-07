# 04 — Custom Creatures & Objects: Fisobs v5.1, CreatureTemplate, AI, PhysicalObject, GraphicsModule & Pom v3.2

> **Phạm vi tài liệu**: Tài liệu kỹ thuật chuyên sâu cho lập trình viên tạo **sinh vật mới (Custom Creatures)**, **vật phẩm/vũ khí/thức ăn (Custom Items/Weapons/Consumables)** và **đối tượng/hiệu ứng đặt trong phòng (Pom & EffExt)**. Mọi API được đối chiếu trực tiếp từ mã nguồn **Fisobs v5.1.0** (`Dual-Iron/fisobs`), **Pom v3.2** (`Rain-World-Modding/Pom`) và [Rain World Modding Wiki](https://rainworldmodding.miraheze.org/wiki/Main_Page) (hỗ trợ cả **Downpour 1.9** và **Watcher 1.10+ / 1.11.x**).

---

## Mục Lục

1. [Kiến Trúc Hai Tầng Của Rain World (Abstract vs Realized)](#1-kiến-trúc-hai-tầng-của-rain-world-abstract-vs-realized)
2. [Framework Fisobs v5.1: `Content.Register`, `Critob`, `Fisob`, `Icon`, `ItemProperties` & Sandbox](#2-framework-fisobs-v51-contentregister-critob-fisob-icon-itemproperties--sandbox)
3. [Tạo Custom Creature Hoàn Chỉnh Với `Critob`, `CreatureFormula`, `Relationships` & AI](#3-tạo-custom-creature-hoàn-chỉnh-với-critob-creatureformula-relationships--ai)
4. [Cây Kế Thừa `CreatureTemplate` (Vanilla, Downpour & Watcher 1.10+)](#4-cây-kế-thừa-creaturetemplate-vanilla-downpour--watcher-110)
5. [Tạo Custom Item, Weapon & Consumable (`Fisob`, `PhysicalObject`, `Weapon`, `IPlayerEdible`, `GraphicsModule`)](#5-tạo-custom-item-weapon--consumable-fisob-physicalobject-weapon-iplayeredible-graphicsmodule)
6. [Tạo Custom Object Thuần C# Không Cần Fisobs](#6-tạo-custom-object-thuần-c-không-cần-fisobs)
7. [Pom v3.2 (Placed Objects Manager) & EffExt (Custom Room Effects)](#7-pom-v32-placed-objects-manager--effext-custom-room-effects)
8. [Nguồn Tham Khảo Chính Thống](#8-nguồn-tham-khảo-chính-thống)

---

## 1. Kiến Trúc Hai Tầng Của Rain World (Abstract vs Realized)

Để mô phỏng cả một khu vực rộng lớn mà không giật lag, mọi thực thể (sinh vật và vật phẩm) trong Rain World đều tách thành **2 tầng độc lập**:

| Tầng | Lớp cơ sở | Vòng đời & Nhiệm vụ |
|---|---|---|
| **Abstract (Trừu tượng)** | `AbstractWorldEntity` → `AbstractPhysicalObject` → `AbstractCreature` | Tồn tại suốt cả cycle (ngay cả khi ở phòng khác). Lưu vị trí cấp phòng (`WorldCoordinate`), `EntityID`, `CreatureState` (`HealthState`), `AbstractCreatureAI` (di chuyển giữa các phòng offscreen), và tuần tự hóa ra chuỗi save (`ToString()`). |
| **Realized (Vật lý & Đồ họa)** | `UpdatableAndDeletable` → `PhysicalObject` → `PlayerCarryableItem` / `Weapon` / `Creature` + `GraphicsModule` (`IDrawable`) | Chỉ được tạo ra khi người chơi tới gần phòng (`AbstractPhysicalObject.Realize()` / `AbstractCreature.Realize()`) và bị hủy (`Abstractize()`) khi người chơi đi xa. Chạy vật lý **40 tick/giây** (`Update(bool eu)`), va chạm (`BodyChunk`), AI chi tiết (`ArtificialIntelligence`), và vẽ đồ họa ở FPS màn hình (`DrawSprites(..., float timeStacker, ...)`). |

---

## 2. Framework Fisobs v5.1: `Content.Register`, `Critob`, `Fisob`, `Icon`, `ItemProperties` & Sandbox

**[Fisobs](https://github.com/Dual-Iron/fisobs)** (nhánh `master` **v5.1.1** trong `modinfo.json` / assembly `v5.1.0`, release tag `5.0.0`, hỗ trợ **Watcher v1.11.8**; xem giải phẫu mã nguồn đầy đủ 46 hook & 2 ví dụ mẫu tại [`03-fisobs-library-reference.md`](../mod-case-studies/03-fisobs-library-reference.md)) loại bỏ hàng trăm dòng hook lặp lại khi đăng ký sinh vật hoặc vật phẩm vào SaveState, WorldLoader, Sandbox, Arena, Expedition, DevTools Map, Scavenger AI và Player Grabability.

> **Cảnh báo Dependency ID cực kỳ quan trọng**:
> - Trong `modinfo.json`: `"requirements": ["fisobs"]`
> - Trong C#: `[BepInDependency("io.github.dual.fisobs", BepInDependency.DependencyFlags.HardDependency)]`
> - *(Ghi chú Watcher v1.10+/v1.11+: Kể từ Fisobs v5.1.x, DLL đóng gói tại `Fisobs/newest/plugins/Fisobs.dll`, đã ngưng hook `Paginator` cũ, bổ sung `insertAfter` cho Sandbox Unlock và đọc `<oB>` `rippleLayer` trong `FisobRegistry`!)*

### Đăng ký tập trung trong `Plugin.OnEnable()`
```csharp
using BepInEx;
using Fisobs.Core;

[BepInPlugin("author.mymod", "My Entities", "1.0.0")]
[BepInDependency("io.github.dual.fisobs", BepInDependency.DependencyFlags.HardDependency)]
public sealed class Plugin : BaseUnityPlugin
{
    public void OnEnable()
    {
        Content.Register(new GlowBeetleCritob(), new ShockSpearFisob());
    }
}
```

### Các thành phần cốt lõi của Fisobs

1. **`Icon` (`SimpleIcon` / `DefaultIcon` / custom `Icon`)**:
   - Quyết định sprite và màu trên bản đồ Story và menu Sandbox.
   - **Tự động load icon**: Trong `LoadResources(RainWorld)`, nếu để mặc định `DefaultIcon`, Fisobs tự tìm embedded resource hoặc atlas tên `icon_<Type.value>` và gói thành `SimpleIcon`.
   - Khi có nhiều biến thể dữ liệu (vd màu sắc/kích cỡ khác nhau), kế thừa `Icon` và override `Data(AbstractPhysicalObject apo)`, `SpriteName(int data)`, `SpriteColor(int data)`.

2. **`ItemProperties`** (dùng cho cả `Fisob.Properties(PhysicalObject)` và `Critob.Properties(Creature)`):
   - `ScavCollectScore(Scavenger scav, ref int score)`: giá trị sưu tầm với Scavenger (Pearl=10, Spear=3, Mushroom=2, không quan tâm=0).
   - `ScavWeaponPickupScore(Scavenger scav, ref int score)`: điểm nhặt làm vũ khí (ExplosiveSpear=4, Spear=3, SporePuff=1).
   - `ScavWeaponUseScore(Scavenger scav, ref int score)`: mức sẵn sàng ném theo `scav.AI.currentViolenceType` (Lethal vs NonLethal).
   - `LethalWeapon(Scavenger scav, ref bool isLethal)`: nếu `true`, Scavenger sẽ cố tình ném trượt khi chỉ muốn cảnh cáo.
   - `Grabability(Player player, ref Player.ObjectGrabability grabability)`: `CantGrab`, `OneHand`, `BigOneHand`, `TwoHands`, `Drag`.
   - `Throwable(Player player, ref bool throwable)`: có ném được không (như VultureMask = `false`).
   - `Nourishment(Player player, ref int quarterPips)`: số phần tư food pip (4 = 1 pip đầy; `-1` với Saint gây choáng; **chỉ có tác dụng khi vật phẩm implement `IPlayerEdible`**).

3. **Sandbox Unlocks (`RegisterUnlock`)**:
   - Truyền `parent: MultiplayerUnlocks.SandboxUnlockID.Slugcat` nếu muốn **mở khóa sẵn ngay lập tức** trong Sandbox; nếu muốn mở khóa theo 1 sinh vật vanilla, truyền ID của sinh vật đó (vd `PinkLizard`).
   - **Mới từ Fisobs v5.1.0**: Overload nhận `List<MultiplayerUnlocks.SandboxUnlockID> insertAfter` để chèn icon của bạn ngay sau một danh sách ứng viên trong bảng Sandbox thay vì bị đẩy xuống cuối!

---

## 3. Tạo Custom Creature Hoàn Chỉnh Với `Critob`, `CreatureFormula`, `Relationships` & AI

### 3.1. Định nghĩa `Critob` (Metadata, Template, Relationships, World Aliases, Pathing)

```csharp
using System.Collections.Generic;
using DevInterface;
using Fisobs.Core;
using Fisobs.Creatures;
using Fisobs.Properties;
using Fisobs.Sandbox;
using RWCustom;
using UnityEngine;

namespace MyAuthor.GlowBeetle;

public static class MyCritEnums
{
    public static readonly CreatureTemplate.Type GlowBeetle = new("GlowBeetle", register: true);
    public static readonly MultiplayerUnlocks.SandboxUnlockID GlowBeetleUnlock = new("GlowBeetle", register: true);
}

public sealed class GlowBeetleCritob : Critob
{
    public GlowBeetleCritob() : base(MyCritEnums.GlowBeetle)
    {
        Icon = new SimpleIcon("Kill_EggBug", new Color(0.3f, 0.95f, 0.85f));
        LoadedPerformanceCost = 35f;            // Batfly=10, Lizard=50, Scav/Leviathan=300
        SandboxPerformanceCost = new SandboxPerformanceCost(0.4f, 0.1f);
        ShelterDanger = ShelterDanger.Safe;     // Safe | Hostile | TooLarge
        CreatureName = "Glow Beetle";

        // Fisobs v5.1.x: chèn sau EggBug (hoặc mở khóa sẵn với parent = Slugcat); KillScore dùng static factory!
        RegisterUnlock(
            insertAfter: new List<MultiplayerUnlocks.SandboxUnlockID> { MultiplayerUnlocks.SandboxUnlockID.EggBug },
            killScore: KillScore.Configurable(4),
            type: MyCritEnums.GlowBeetleUnlock,
            parent: MultiplayerUnlocks.SandboxUnlockID.Slugcat,
            data: 0
        );
    }

    // 1. Tạo CreatureTemplate bằng CreatureFormula (kế thừa prebaked pathing từ ancestor!)
    public override CreatureTemplate CreateTemplate()
    {
        CreatureFormula cf = new(CreatureTemplate.Type.EggBug, this)
        {
            HasAI = true,
            InstantDeathDamage = 1.5f,
            Pathing = PreBakedPathing.Ancestral(CreatureTemplate.Type.EggBug),
            DefaultRelationship = new CreatureTemplate.Relationship(CreatureTemplate.Relationship.Type.Afraid, 0.4f),
        };
        cf.DamageResistances.Base = 1.2f;
        cf.DamageResistances.Electric = 5f;     // AttackResist là struct field trực tiếp (Base/Blunt/Stab/Bite/Water/Explosion/Electric)
        cf.StunResistances.Base = 1.0f;

        CreatureTemplate t = cf.IntoTemplate();
        t.visualRadius = 800f;
        t.waterVision = 0.5f;
        t.throughSurfaceVision = 0.7f;
        t.lungCapacity = 1000f;
        t.meatPoints = 3;
        t.communityInfluence = 0.2f;
        return t;
    }

    // 2. Thiết lập chuỗi thức ăn & quan hệ sinh thái
    public override void EstablishRelationships()
    {
        var r = new Relationships(Type);
        r.Fears(CreatureTemplate.Type.LizardTemplate, 0.85f);
        r.EatenBy(CreatureTemplate.Type.LizardTemplate, 0.8f);
        r.Fears(CreatureTemplate.Type.Slugcat, 0.6f);
        r.Ignores(CreatureTemplate.Type.Fly);
        r.IsInPack(Type, 0.5f);
    }

    // 3. Tên gọi tắt trong world_XX.txt (không phân biệt hoa/thường)
    public override IEnumerable<string> WorldFileAliases() => new[] { "glowbeetle", "gbeetle" };

    // 4. Nhóm Room Attractiveness trong Dev Tools Map Tab
    public override IEnumerable<RoomAttractivenessPanel.Category> DevtoolsRoomAttraction() =>
        new[] { RoomAttractivenessPanel.Category.LikesInside, RoomAttractivenessPanel.Category.Dark };

    public override string DevtoolsMapName(AbstractCreature acrit) => "GBt";

    // 5. Khởi tạo State, AbstractAI, RealizedAI và RealizedCreature
    public override CreatureState CreateState(AbstractCreature acrit) => new HealthState(acrit);
    public override AbstractCreatureAI CreateAbstractAI(AbstractCreature acrit) => new GlowBeetleAbstractAI(acrit.world, acrit);
    public override ArtificialIntelligence CreateRealizedAI(AbstractCreature acrit) => new GlowBeetleAI(acrit, acrit.world);
    public override Creature CreateRealizedCreature(AbstractCreature acrit) => new GlowBeetle(acrit, acrit.world);

    // 6. Tùy biến khả năng ăn xác, cầm nắm, pathing đặc biệt
    public override void CorpseIsEdible(Player player, Creature crit, ref bool canEatMeat) => canEatMeat = true;
    public override ItemProperties? Properties(Creature crit) => new GlowBeetleProperties();
    public override void ConnectionIsAllowed(AImap map, MovementConnection connection, ref bool? allow) { }
    public override void TileIsAllowed(AImap map, IntVector2 tilePos, ref bool? allow) { }
}
```

### 3.2. Khung `ArtificialIntelligence` + Trackers + `PathFinder`
AI chuẩn trong Rain World hoạt động theo mô hình **Module Composition** (đăng ký các `AIModule` vào danh sách `modules` rồi gọi `base.Update()`):

```csharp
public sealed class GlowBeetleAI : ArtificialIntelligence, IUseARelationshipTracker
{
    public readonly GlowBeetle beetle;
    public Behavior behavior = Behavior.Idle;

    public enum Behavior { Idle, Flee, Hunt, ReturnPrey, EscapeRain }

    public GlowBeetleAI(AbstractCreature creature, World world) : base(creature, world)
    {
        beetle = (GlowBeetle)creature.realizedCreature;
        beetle.AI = this;

        // Đăng ký các module AI tiêu chuẩn của game:
        AddModule(new StandardPather(this, world, creature));
        pathFinder.stepsPerFrame = 20;
        AddModule(new Tracker(this, visionTracks: 10, smellTracks: 4, rememberCreatureFrames: 400, chanceToForget: 0.05f));
        AddModule(new ThreatTracker(this, maxRememberedThreats: 3));
        AddModule(new RainTracker(this));
        AddModule(new DenFinder(this, creature));
        AddModule(new UtilityComparer(this));
        AddModule(new RelationshipTracker(this, tracker));

        // So sánh mức độ ưu tiên hành vi qua UtilityComparer:
        utilityComparer.AddComparedModule(threatTracker, null, weight: 1f, importance: 1.1f);
        utilityComparer.AddComparedModule(rainTracker, null, weight: 1f, importance: 1.1f);
    }

    public override void Update()
    {
        base.Update();
        if (beetle.room == null) return;

        AIModule? mostUrgent = utilityComparer.HighestUtilityModule();
        float urgency = utilityComparer.HighestUtility();

        if (urgency > 0.1f && mostUrgent is ThreatTracker)
        {
            behavior = Behavior.Flee;
            WorldCoordinate fleeDest = threatTracker.FleeTo(creature.pos, 10, 30, considerLeavingRoom: true);
            creature.abstractAI.SetDestination(fleeDest);
        }
        else if (urgency > 0.1f && mostUrgent is RainTracker && denFinder.GetDenPosition() is WorldCoordinate den)
        {
            behavior = Behavior.EscapeRain;
            creature.abstractAI.SetDestination(den);
        }
        else
        {
            behavior = Behavior.Idle;
        }
    }

    // Yêu cầu của IUseARelationshipTracker:
    AIModule IUseARelationshipTracker.ModuleToTrackRelationship(CreatureTemplate.Relationship rel) =>
        rel.type == CreatureTemplate.Relationship.Type.Afraid ? threatTracker : null!;

    RelationshipTracker.TrackedCreatureState IUseARelationshipTracker.CreateTrackedCreatureState(
        RelationshipTracker.DynamicRelationship rel) => new();

    CreatureTemplate.Relationship IUseARelationshipTracker.UpdateDynamicRelationship(
        RelationshipTracker.DynamicRelationship dRelation) =>
        StaticRelationship(dRelation.trackerRep.representedCreature);
}
```

### 3.3. `Creature` + `GraphicsModule`
- Trong `Creature.InitiateGraphicsModule()`: gán `graphicsModule = new GlowBeetleGraphics(this);`.
- Trong `Creature.Update(bool eu)`: gọi `base.Update(eu)`, sau đó nếu `Consious` (tỉnh táo, chưa chết/choáng) thì đọc `AI.pathFinder.GetDestination` / `followingConnection` để tạo lực đẩy `bodyChunks[i].vel` (nhớ xử lý `enteringShortCut` khi `MovementConnection.type == ShortCut`!).
- Trong `GraphicsModule`: kế thừa `GraphicsModule`, override 4 hàm vẽ `InitiateSprites`, `DrawSprites`, `ApplyPalette`, `AddToContainer` (xem chi tiết Futile / `TriangleMesh` ở Guide 05).

---

## 4. Cây Kế Thừa `CreatureTemplate` (Vanilla, Downpour & Watcher 1.10+)

Khi chọn **`ancestor`** trong `new CreatureFormula(ancestor, this)` và `PreBakedPathing.Ancestral(ancestor)`, chọn loài có kiểu di chuyển tương đồng nhất để tận dụng luôn dữ liệu đường đi đã bake sẵn của toàn bộ các vùng trong game (nếu tự tạo pathing mới không kế thừa, sinh vật sẽ không đi lại trơn tru trên các vùng cũ chưa được bake lại cho nó!).

| Gốc (Ancestor) | Các loài kế thừa tiêu biểu | Đặc trưng di chuyển (Prebaked Pathing) |
|---|---|---|
| `LizardTemplate` | `PinkLizard`, `GreenLizard`, `BlueLizard`, `YellowLizard`, `WhiteLizard`, `RedLizard`, `BlackLizard`, `Salamander`, `CyanLizard`, `SpitLizard` [DLC], `EelLizard` [DLC], `ZoopLizard` [DLC], `TrainLizard` [MSC], **`BlizzardLizard` / `BasiliskLizard` / `IndigoLizard` / `PeachLizard`** [Watcher] | Đi mặt đất, leo cột; riêng `BlueLizard`/`WhiteLizard`/`CyanLizard` có leo tường nền Layer 2; `Salamander`/`EelLizard` có bơi. |
| `BigSpider` | `SpitterSpider`, `MotherSpider` [DLC] | Leo cột + tường Layer 2 + nhảy xa. *(Cảnh báo: cần phòng có tường nền nối liên thông để tránh lag pathfinding!)* |
| `Centipede` | `RedCentipede`, `Centiwing`, `SmallCentipede`, `AquaCenti` [DLC] | Bò trên tường/cột; `Centiwing` bay; `AquaCenti` bơi. |
| `Scavenger` | `ScavengerElite` [DLC], `ScavengerKing` [MSC], **`ScavengerTemplar` / `ScavengerDisciple`** [Watcher] | Leo trèo thông minh, đi hầm, dùng vũ khí, hệ thống xã hội cộng đồng. |
| `DaddyLongLegs` | `BrotherLongLegs`, `TerrorLongLegs` [DLC], `Inspector` [DLC], `HunterDaddy` [MSC] | Di chuyển bằng xúc tu bám bề mặt. |
| `Vulture` / `CicadaA` / `BigNeedleWorm` | `KingVulture`, `CicadaB`, `SmallNeedleWorm`, `MirosVulture` [DLC] | Bay tự do (Vulture dùng offscreen sky den). |
| `Leech` / `JetFish` / `BigEel` | `SeaLeech`, `JungleLeech` [DLC] | Bơi trong nước. |
| `TentaclePlant` | `PoleMimic` | Cố định tại hang, thò xúc tu. |
| **Gốc mới của The Watcher (1.10+)** | `DrillCrab` → `TowerCrab`; `SandGrub` → `BigSandGrub`; `BigMoth` → `SmallMoth`; `Loach` → `RotLoach`; cùng các gốc độc lập: `Barnacle`, `BoxWorm`, `FireSprite`, `Rattler`, `SkyWhale`, `Rat`, `Frog`, `Tardigrade`, `Angler`, `RippleSpider`, `MothGrub` | **Lưu ý tương thích**: Nếu chọn ancestor thuộc `[MSC]` hoặc `[Watcher]`, mod của bạn **bắt buộc phải có DLC tương ứng được bật** (nếu không `StaticWorld.GetCreatureTemplate` sẽ lỗi/null)! |

---

## 5. Tạo Custom Item, Weapon & Consumable (`Fisob`, `PhysicalObject`, `Weapon`, `IPlayerEdible`, `GraphicsModule`)

### 5.1. Đăng ký Item với `Fisob` + `AbstractPhysicalObject` tùy biến + `ItemProperties`

```csharp
using Fisobs.Core;
using Fisobs.Items;
using Fisobs.Properties;
using Fisobs.Sandbox;
using UnityEngine;

namespace MyAuthor.ShockSpear;

public static class MyItemEnums
{
    public static readonly AbstractPhysicalObject.AbstractObjectType ShockSpear = new("ShockSpear", register: true);
    public static readonly MultiplayerUnlocks.SandboxUnlockID ShockSpearUnlock = new("ShockSpear", register: true);
}

public sealed class ShockSpearAbstract : AbstractPhysicalObject
{
    public int charges;

    public ShockSpearAbstract(World world, WorldCoordinate pos, EntityID ID, int charges = 3)
        : base(world, MyItemEnums.ShockSpear, null, pos, ID)
    {
        this.charges = charges;
    }

    public override void Realize()
    {
        base.Realize();
        realizedObject ??= new ShockSpear(this, world);
    }

    // Lưu thêm trường `charges` vào chuỗi save của game (dùng dấu phân cách <oA> chuẩn của Rain World)
    public override string ToString() => this.SaveToString($"{charges}");
}

public sealed class ShockSpearFisob : Fisob
{
    public ShockSpearFisob() : base(MyItemEnums.ShockSpear)
    {
        Icon = new SimpleIcon("Symbol_Spear", Color.cyan);
        SandboxPerformanceCost = new SandboxPerformanceCost(0.2f, 0f);
        RegisterUnlock(MyItemEnums.ShockSpearUnlock, parent: MultiplayerUnlocks.SandboxUnlockID.Slugcat, data: 3);
    }

    public override AbstractPhysicalObject Parse(World world, EntitySaveData saveData, SandboxUnlock? unlock)
    {
        int charges = unlock?.Data ?? (int.TryParse(saveData.CustomData, out int parsed) ? parsed : 3);
        return new ShockSpearAbstract(world, saveData.Pos, saveData.ID, charges);
    }

    public override ItemProperties Properties(PhysicalObject forObject) => new ShockSpearProperties();
}

public sealed class ShockSpearProperties : ItemProperties
{
    public override void Throwable(Player player, ref bool throwable) => throwable = true;
    public override void Grabability(Player player, ref Player.ObjectGrabability grabability) =>
        grabability = Player.ObjectGrabability.BigOneHand;
    public override void ScavCollectScore(Scavenger scav, ref int score) => score = 4;
    public override void ScavWeaponPickupScore(Scavenger scav, ref int score) => score = 4;
    public override void ScavWeaponUseScore(Scavenger scav, ref int score) => score = 4;
    public override void LethalWeapon(Scavenger scav, ref bool isLethal) => isLethal = true;
}
```

### 5.2. Lớp Vũ khí (`Weapon`) & Vật phẩm ăn được (`IPlayerEdible`)

- **Khi làm Vũ khí (kế thừa `Weapon`)**:
  - `Weapon` đã kế thừa sẵn `PlayerCarryableItem` và implement `IDrawable` + logic ném bay (`Mode.Thrown`), va chạm sinh vật (`HitSomething(SharedPhysics.CollisionResult result, bool eu)`), đập tường (`HitWall()`), nhấp nháy gợi ý nhặt (`blink`).
  - Trong `HitSomething`: gọi `crit.Violence(firstChunk, firstChunk.vel * firstChunk.mass, result.chunk, result.onAppendagePos, Creature.DamageType.Electric, damage: 1.5f, stunBonus: 80f)`, phát âm thanh `room.PlaySound(SoundID.Centipede_Shock, firstChunk)`, tạo hiệu ứng `room.AddObject(new ShockWave(...))`, giảm `AbstractShock.charges`.
- **Khi làm Thức ăn / Consumable (kế thừa `PlayerCarryableItem`, implement `IPlayerEdible`)**:
  ```csharp
  public sealed class CrystalBerry : PlayerCarryableItem, IPlayerEdible
  {
      private int _bites = 3;
      public int BitesLeft => _bites;
      public int FoodPoints => 1;
      public bool Edible => true;
      public bool AutomaticPickUp => true;

      public CrystalBerry(AbstractPhysicalObject abstr) : base(abstr)
      {
          bodyChunks = new[] { new BodyChunk(this, 0, Vector2.zero, 6f, 0.08f) };
          bodyChunkConnections = System.Array.Empty<BodyChunkConnection>();
          gravity = 0.9f; airFriction = 0.999f; waterFriction = 0.9f;
          surfaceFriction = 0.4f; collisionLayer = 1; bounce = 0.2f; buoyancy = 0.95f;
      }

      public void BitByPlayer(Creature.Grasp grasp, bool eu)
      {
          _bites--;
          room.PlaySound(_bites == 0 ? SoundID.Slugcat_Eat_Dangle_Fruit : SoundID.Slugcat_Bite_Dangle_Fruit, firstChunk.pos);
          firstChunk.MoveFromOutsideMyUpdate(eu, grasp.grabber.mainBodyChunk.pos);
          if (_bites < 1)
          {
              ((Player)grasp.grabber).ObjectEaten(this);
              grasp.Release();
              Destroy();
          }
      }

      public void ThrowByPlayer() { }
      // + Override PlaceInRoom, Update, InitiateSprites, DrawSprites, ApplyPalette, AddToContainer
  }
  ```
- **Lưu ý bắt buộc trong `IDrawable.DrawSprites`**:
  1. Nội suy vị trí bằng `Vector2.Lerp(firstChunk.lastPos, firstChunk.pos, timeStacker) - camPos` và góc xoay bằng `Vector3.Slerp(lastRotation, rotation, timeStacker)` để mượt ở mọi FPS (vật lý 40 TPS vs màn hình 60–144+ Hz).
  2. Luôn có 2 dòng dọn dẹp ở cuối `DrawSprites`:
     ```csharp
     if (slatedForDeletetion || rCam.room != room)
         sLeaser.CleanSpritesAndRemove();
     ```
  3. Cập nhật bóng tối theo phòng (`darkness = rCam.room.Darkness(pos) * (1f - rCam.room.LightSourceExposure(pos))`) và chỉ gọi `ApplyPalette` khi `darkness != lastDarkness` để tối ưu hiệu năng.

---

## 6. Tạo Custom Object Thuần C# Không Cần Fisobs

Nếu bạn muốn tạo vật phẩm nhẹ không có dependency ngoài (không cần Sandbox / Scavenger tự động), bạn cần tối thiểu 4 hook sau:
1. Đăng ký/hủy `AbstractPhysicalObject.AbstractObjectType` trong `OnModsInit` / `OnModsDisabled`.
2. Hook `On.AbstractPhysicalObject.Realize`: nếu `self.type == MyType` thì gán `self.realizedObject = new MyItem(self)`.
3. Hook `On.SaveState.AbstractPhysicalObjectFromString` (nếu có dữ liệu lưu tùy chỉnh): parse chuỗi lưu về subclass `AbstractPhysicalObject` của bạn.
4. Hook `On.Player.Grabability`, `On.ItemSymbol.SpriteNameForItem`, `On.ItemSymbol.ColorForItem` để người chơi nhặt được và hiển thị icon trên map/shelter.

---

## 7. Pom v3.2 (Placed Objects Manager) & EffExt (Custom Room Effects)

**[Pom](https://github.com/Rain-World-Modding/Pom)** (bản hiện tại **v3.2**, tương thích Watcher 1.10+/1.11+, modinfo ID `"pom"`) là tiêu chuẩn vàng để thêm **PlacedObject** (đối tượng đặt trực tiếp trong Dev Tools → Objects Tab) và **Room Effect** (qua module **`EffExt`** tích hợp sẵn trong Pom!).

### 7.1. Đăng ký PlacedObject với Pom (`ManagedData` + `ManagedField` Attributes)

Các kiểu `ManagedField` sẵn có trong `Pom.Pom`:
- `FloatField`, `IntegerField`, `BooleanField`, `StringField`, `ColorField`, `EnumField<E>`, `ExtEnumField<XE>` (mỗi field hỗ trợ 4 kiểu control UI: `slider`, `button`, `arrows`, `text`).
- `Vector2Field` (tay cầm kéo trực quan dạng `line`, `circle`, `rect`, `none`), `DrivenVector2Field` (ràng buộc theo Vector2Field khác), `IntVector2Field` (tọa độ ô tile), `Vector2ArrayField` (chuỗi điểm `Chain`/`Polygon` cố định), `Vector2ListField` (danh sách điểm thêm/xóa động).

```csharp
using System;
using DevInterface;
using Pom;
using UnityEngine;
using static Pom.Pom;

namespace MyAuthor.WindTunnel;

// 1. Dữ liệu tuần tự hóa tự động vào XX_ROOM_settings.txt + tự sinh UI DevTools
public sealed class WindTunnelData : ManagedData
{
#pragma warning disable CS0649
    [FloatField("strength", 0.1f, 5f, 1.0f, 0.1f, ManagedFieldWithPanel.ControlType.slider, "Wind Strength")]
    public float strength;

    [BooleanField("active", true, ManagedFieldWithPanel.ControlType.button, "Enabled")]
    public bool active;

    [ColorField("tint", 0.7f, 0.9f, 1f, 1f, ManagedFieldWithPanel.ControlType.button, "Tint")]
    public Color tint;

    [Vector2Field("size", 100f, 60f, Vector2Field.VectorReprType.rect)]
    public Vector2 size;

    [ExtEnumField<SoundID>("sound", nameof(SoundID.Wind_Heavy_LOOP), new[] { nameof(SoundID.Wind_Heavy_LOOP), nameof(SoundID.None) })]
    public SoundID sound = SoundID.Wind_Heavy_LOOP;
#pragma warning restore CS0649

    public WindTunnelData(PlacedObject owner) : base(owner, null) { }
}

// 2. Logic runtime trong Room (constructor chấp nhận (PlacedObject, Room), (Room, PlacedObject), hoặc (Room))
public sealed class WindTunnelObject : UpdatableAndDeletable
{
    private readonly PlacedObject _pObj;
    private WindTunnelData Data => (WindTunnelData)_pObj.data;

    public WindTunnelObject(PlacedObject pObj, Room room)
    {
        _pObj = pObj;
        this.room = room;
    }

    public override void Update(bool eu)
    {
        base.Update(eu);
        if (!Data.active || room == null) return;

        Rect bounds = new(
            Mathf.Min(_pObj.pos.x, _pObj.pos.x + Data.size.x),
            Mathf.Min(_pObj.pos.y, _pObj.pos.y + Data.size.y),
            Mathf.Abs(Data.size.x),
            Mathf.Abs(Data.size.y));

        foreach (var layer in room.physicalObjects)
            foreach (var obj in layer)
                foreach (var chunk in obj.bodyChunks)
                    if (bounds.Contains(chunk.pos))
                        chunk.vel.x += Data.strength * 0.4f;
    }
}

// 3. Đăng ký trong Plugin.OnEnable():
// RegisterManagedObject<WindTunnelObject, WindTunnelData, ManagedRepresentation>("WindTunnel", category: "MyMod", singleInstance: false);
// (Hoặc dùng RegisterEmptyObjectType<MyData, ManagedRepresentation>("MyMarker", "MyMod") nếu chỉ cần lưu vị trí/dữ liệu không cần spawn UAD!)
```

### 7.2. Tạo Custom Room Effect bằng `EffExt` (Tích hợp sẵn trong Pom)
Thay vì tự hook `RoomSettings.RoomEffect.Type` và `DevInterface.RoomSettingsPage`, dùng `EffExt.EffectDefinitionBuilder` trong `OnEnable()`:

```csharp
using EffExt;

// Trong Plugin.OnEnable():
new EffectDefinitionBuilder("MyAcidMist")
    .AddFloatField("damage_rate", 0f, 5f, 0.1f, 1f, "Damage Rate")
    .AddIntField("tick_interval", 10, 120, 40, "Tick Interval")
    .AddBoolField("hurt_creatures", true, "Affect Creatures")
    .AddStringField("tag", "default", "Tag")
    .SetUADFactory((room, data, firstTimeRealized) => new AcidMistController(room, data))
    .SetCategory("MyModEffects")
    .Register();

public sealed class AcidMistController : UpdatableAndDeletable
{
    private readonly EffectExtraData _data;
    public AcidMistController(Room room, EffectExtraData data) { this.room = room; _data = data; }

    public override void Update(bool eu)
    {
        base.Update(eu);
        float intensity = _data.Amount; // Giá trị cường độ [0..1] của chính RoomEffect trong DevTools!
        float dmg = _data.GetFloat("damage_rate") * intensity;
        bool hurtCrits = _data.GetBool("hurt_creatures");
    }
}
```

---

## 8. Nguồn Tham Khảo Chính Thống

- **Fisobs v5.1.0**:
  - [Dual-Iron/fisobs](https://github.com/Dual-Iron/fisobs) (`Critob.cs`, `Fisob.cs`, `CreatureFormula.cs`, `Relationships.cs`, `ItemProperties.cs`, `Icon.cs`, `Content.cs`)
- **Pom v3.2 & EffExt**:
  - [Rain-World-Modding/Pom](https://github.com/Rain-World-Modding/Pom) (`README.md`, `Pom/Pom.cs`, `Pom/Pom.Fields.cs`, `Pom/Examples.cs`)
- **Rain World Modding Wiki**:
  - [Creating a Custom Object](https://rainworldmodding.miraheze.org/wiki/Creating_a_Custom_Object)
  - [CreatureTemplate Inheritance](https://rainworldmodding.miraheze.org/wiki/CreatureTemplate_Inheritance)
  - [Creating a Cosmetic Insect](https://rainworldmodding.miraheze.org/wiki/Creating_a_Cosmetic_Insect)
  - [Rain World Code Structure/PhysicalObject](https://rainworldmodding.miraheze.org/wiki/Rain_World_Code_Structure/PhysicalObject), [AbstractWorldEntity](https://rainworldmodding.miraheze.org/wiki/Rain_World_Code_Structure/AbstractWorldEntity), [UpdatableAndDeletable](https://rainworldmodding.miraheze.org/wiki/Rain_World_Code_Structure/UpdatableAndDeletable)
