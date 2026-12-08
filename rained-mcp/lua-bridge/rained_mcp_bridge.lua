--[[
  rained_mcp_bridge.lua — Non-invasive Live Editor Bridge for rained-mcp / rained-cli
  Compatible with Rained v2.5.1 (Lua API v4.4.1).

  INSTALLATION (never modify Rained source!):
    Copy this file into your Rained autoload scripts directory:
      - Portable Windows zip (UserFilesPath=[asm]):
          <rained-install-dir>\scripts\autoload\rained_mcp_bridge.lua
      - Windows installer (UserFilesPath=[winappdata]):
          %APPDATA%\rained\scripts\autoload\rained_mcp_bridge.lua
      - Linux XDG (UserFilesPath=[xdg]):
          ~/.config/rained/scripts/autoload/rained_mcp_bridge.lua

    Rained loads <scriptsPath>/init.lua, which runs autorequire("autoload", true).
    Restart Rained (or reload scripts). The bridge polls a local file queue directory:
      os.getenv("RAINED_BRIDGE_DIR") or (<TEMP>/rained-mcp-bridge)
]]

if rained.isBatchMode() then return end

local SEP = (os.getname and os.getname() == "windows") and "\\" or "/"
local IS_WINDOWS = (os.getname and os.getname() == "windows") or false

local function getBridgeDir()
    local envDir = os.getenv("RAINED_BRIDGE_DIR")
    if envDir and #envDir > 0 then return envDir end
    local tmp = os.getenv("TEMP") or os.getenv("TMP") or os.getenv("TMPDIR") or "/tmp"
    return tmp .. SEP .. "rained-mcp-bridge"
end

local BRIDGE_DIR = getBridgeDir()
local REQ_DIR = BRIDGE_DIR .. SEP .. "requests"
local RES_DIR = BRIDGE_DIR .. SEP .. "responses"
local EVENTS_DIR = BRIDGE_DIR .. SEP .. "events"
local STATUS_PATH = BRIDGE_DIR .. SEP .. "status.json"

pcall(os.mkdir, BRIDGE_DIR)
pcall(os.mkdir, REQ_DIR)
pcall(os.mkdir, RES_DIR)
pcall(os.mkdir, EVENTS_DIR)

-------------------------------------------------------------------------------
-- Minimal self-contained JSON encoder / decoder (Lua 5.4)
-------------------------------------------------------------------------------
local json = {}

local function escapeStr(s)
    return s:gsub('[%z\1-\31\\"]', function(c)
        if c == '"' then return '\\"'
        elseif c == '\\' then return '\\\\'
        elseif c == '\n' then return '\\n'
        elseif c == '\r' then return '\\r'
        elseif c == '\t' then return '\\t'
        else return string.format("\\u%04x", string.byte(c)) end
    end)
end

local function isArray(t)
    local n = 0
    for k, _ in pairs(t) do
        if type(k) ~= "number" or k < 1 or math.floor(k) ~= k then return false end
        if k > n then n = k end
    end
    return n == #t
end

function json.encode(v)
    local tv = type(v)
    if v == nil then return "null"
    elseif tv == "boolean" then return v and "true" or "false"
    elseif tv == "number" then
        if v ~= v or v == math.huge or v == -math.huge then return "null" end
        return tostring(v)
    elseif tv == "string" then
        return '"' .. escapeStr(v) .. '"'
    elseif tv == "table" then
        if isArray(v) then
            local parts = {}
            for i = 1, #v do parts[i] = json.encode(v[i]) end
            return "[" .. table.concat(parts, ",") .. "]"
        else
            local parts = {}
            for k, val in pairs(v) do
                parts[#parts + 1] = '"' .. escapeStr(tostring(k)) .. '":' .. json.encode(val)
            end
            return "{" .. table.concat(parts, ",") .. "}"
        end
    end
    return "null"
end

function json.decode(str)
    local pos = 1
    local len = #str

    local function skipWs()
        while pos <= len do
            local b = str:byte(pos)
            if b == 32 or b == 9 or b == 10 or b == 13 then pos = pos + 1 else break end
        end
    end

    local parseValue

    local function parseString()
        pos = pos + 1 -- skip "
        local out = {}
        while pos <= len do
            local ch = str:sub(pos, pos)
            if ch == '"' then
                pos = pos + 1
                return table.concat(out)
            elseif ch == '\\' then
                local esc = str:sub(pos + 1, pos + 1)
                if esc == '"' or esc == '\\' or esc == '/' then out[#out + 1] = esc; pos = pos + 2
                elseif esc == 'n' then out[#out + 1] = '\n'; pos = pos + 2
                elseif esc == 'r' then out[#out + 1] = '\r'; pos = pos + 2
                elseif esc == 't' then out[#out + 1] = '\t'; pos = pos + 2
                elseif esc == 'b' then out[#out + 1] = '\b'; pos = pos + 2
                elseif esc == 'f' then out[#out + 1] = '\f'; pos = pos + 2
                elseif esc == 'u' then
                    local hex = str:sub(pos + 2, pos + 5)
                    local cp = tonumber(hex, 16) or 32
                    out[#out + 1] = utf8.char(cp)
                    pos = pos + 6
                else
                    out[#out + 1] = esc; pos = pos + 2
                end
            else
                out[#out + 1] = ch
                pos = pos + 1
            end
        end
        error("Unterminated JSON string")
    end

    local function parseNumber()
        local s, e = str:find("^-?%d+%.?%d*[eE]?[+-]?%d*", pos)
        if not s then error("Invalid JSON number at " .. pos) end
        pos = e + 1
        return tonumber(str:sub(s, e))
    end

    local function parseArray()
        pos = pos + 1 -- skip [
        local arr = {}
        skipWs()
        if str:sub(pos, pos) == ']' then pos = pos + 1; return arr end
        while true do
            skipWs()
            arr[#arr + 1] = parseValue()
            skipWs()
            local ch = str:sub(pos, pos)
            if ch == ',' then pos = pos + 1
            elseif ch == ']' then pos = pos + 1; return arr
            else error("Expected ',' or ']' at " .. pos) end
        end
    end

    local function parseObject()
        pos = pos + 1 -- skip {
        local obj = {}
        skipWs()
        if str:sub(pos, pos) == '}' then pos = pos + 1; return obj end
        while true do
            skipWs()
            if str:sub(pos, pos) ~= '"' then error("Expected string key at " .. pos) end
            local k = parseString()
            skipWs()
            if str:sub(pos, pos) ~= ':' then error("Expected ':' at " .. pos) end
            pos = pos + 1
            skipWs()
            obj[k] = parseValue()
            skipWs()
            local ch = str:sub(pos, pos)
            if ch == ',' then pos = pos + 1
            elseif ch == '}' then pos = pos + 1; return obj
            else error("Expected ',' or '}' at " .. pos) end
        end
    end

    parseValue = function()
        skipWs()
        local ch = str:sub(pos, pos)
        if ch == '"' then return parseString()
        elseif ch == '[' then return parseArray()
        elseif ch == '{' then return parseObject()
        elseif str:sub(pos, pos + 3) == 'true' then pos = pos + 4; return true
        elseif str:sub(pos, pos + 4) == 'false' then pos = pos + 5; return false
        elseif str:sub(pos, pos + 3) == 'null' then pos = pos + 4; return nil
        else return parseNumber() end
    end

    return parseValue()
end

-------------------------------------------------------------------------------
-- File & utility helpers
-------------------------------------------------------------------------------
local function writeFileAtomic(targetPath, content)
    local tmpPath = targetPath .. ".tmp"
    local f, err = io.open(tmpPath, "wb")
    if not f then return false, err end
    f:write(content)
    f:close()
    os.remove(targetPath)
    local ok, renErr = os.rename(tmpPath, targetPath)
    if not ok then
        local f2 = io.open(targetPath, "wb")
        if f2 then f2:write(content); f2:close(); os.remove(tmpPath); return true end
        return false, renErr
    end
    return true
end

local function readFile(filePath)
    local f = io.open(filePath, "rb")
    if not f then return nil end
    local content = f:read("*a")
    f:close()
    return content
end

local function normalizePathKey(p)
    if type(p) ~= "string" then return "" end
    local norm = p:gsub("/", "\\")
    if IS_WINDOWS then
        norm = norm:lower()
    end
    return norm
end

local function withHistory(component, fn)
    if rained.history and not rained.history.isChangeActive() then
        rained.history.beginChange(component)
        local ok, res = pcall(fn)
        if rained.history.isChangeActive() then
            rained.history.endChange()
        end
        if not ok then error(res) end
        return res
    else
        return fn()
    end
end

local eventCounter = 0
local function emitEvent(eventType, data)
    pcall(os.mkdir, EVENTS_DIR)
    eventCounter = eventCounter + 1
    local now = os.time()
    local payload = {
        id = string.format("%d-%04d", now, eventCounter),
        type = tostring(eventType),
        timestamp = now,
    }
    if type(data) == "table" then
        for k, v in pairs(data) do
            payload[k] = v
        end
    end
    local safeType = tostring(eventType):gsub("[^%w_%-]", "_")
    local fileName = string.format("%010d_%04d_%s.json", now, eventCounter, safeType)
    local fullPath = EVENTS_DIR .. SEP .. fileName
    local ok, err = writeFileAtomic(fullPath, json.encode(payload))
    return ok, payload, err
end

local DEFAULT_VIEWPORT_W = 800
local DEFAULT_VIEWPORT_H = 600

local function getViewCenterCell()
    local cellSize = (rained.level and rained.level.cellSize) or 20
    local zoom = (rained.view and rained.view.viewZoom) or 1.0
    if zoom <= 0 then zoom = 1.0 end
    local vx = (rained.view and rained.view.viewX) or 0
    local vy = (rained.view and rained.view.viewY) or 0
    local cx = math.floor((vx + (DEFAULT_VIEWPORT_W / (2.0 * zoom))) / cellSize)
    local cy = math.floor((vy + (DEFAULT_VIEWPORT_H / (2.0 * zoom))) / cellSize)
    if rained.isDocumentOpen() then
        local w = rained.level.width or 1
        local h = rained.level.height or 1
        cx = math.max(0, math.min(w - 1, cx))
        cy = math.max(0, math.min(h - 1, cy))
    end
    return cx, cy
end

local function reloadLevelFromDisk(targetPath, preserveView)
    local activeDoc = rained.getActiveDocument()
    local pathToLoad = targetPath
    if not pathToLoad or #pathToLoad == 0 then
        assert(rained.isDocumentOpen(), "No active document open")
        pathToLoad = rained.level.filePath
    end
    assert(type(pathToLoad) == "string" and #pathToLoad > 0, "Active level has no filePath on disk; save it first or provide filePath")

    local oldTabIdx = nil
    local targetKey = normalizePathKey(pathToLoad)
    local docCount = rained.getDocumentCount()
    for i = 1, docCount do
        local info = rained.getDocumentInfo(i)
        if info and info.filePath and normalizePathKey(info.filePath) == targetKey then
            oldTabIdx = i
            break
        end
    end
    if not oldTabIdx and (not targetPath or #targetPath == 0) then
        oldTabIdx = activeDoc
    end

    local savedView = nil
    if preserveView ~= false and rained.isDocumentOpen() and rained.view then
        savedView = {
            viewX = rained.view.viewX,
            viewY = rained.view.viewY,
            viewZoom = rained.view.viewZoom,
            workLayer = rained.view.workLayer,
        }
    end

    -- Open fresh copy from disk first (appends new tab & makes it active; avoids losing open tab on load error)
    local diag = rained.openLevel(pathToLoad, true)

    -- Restore viewport state on the freshly loaded tab
    if savedView and rained.view then
        pcall(function()
            rained.view.viewX = savedView.viewX
            rained.view.viewY = savedView.viewY
            rained.view.viewZoom = savedView.viewZoom
            rained.view.workLayer = savedView.workLayer
        end)
    end

    local closedOld = false
    if oldTabIdx and oldTabIdx >= 1 and oldTabIdx < rained.getDocumentCount() then
        pcall(rained.closeDocument, oldTabIdx)
        closedOld = true
        -- Ensure newly reloaded tab remains active
        if not rained.isDocumentOpen() and rained.getDocumentCount() > 0 then
            rained.setActiveDocument(rained.getDocumentCount())
        end
    end

    return {
        reloaded = true,
        filePath = pathToLoad,
        closedOldTab = closedOld,
        activeDocument = rained.getActiveDocument(),
        diagnostics = diag,
    }
end

local function findEffect(args)
    local count = rained.effects.getCount()
    if args.index ~= nil then
        local idx = math.floor(tonumber(args.index))
        assert(idx >= 1 and idx <= count, "Effect index out of range: " .. tostring(idx) .. " (count=" .. tostring(count) .. ")")
        return rained.effects.getEffect(idx), idx
    end
    local targetName = args.name or args.effectName
    assert(type(targetName) == "string" and #targetName > 0, "Effect 'index' or 'name' is required")
    for i = 1, count do
        if rained.effects.getEffectName(i) == targetName then
            return rained.effects.getEffect(i), i
        end
    end
    return nil, nil
end

local function serializeEffectInfo(eff, idx)
    local info = {
        index = idx,
        name = eff.name,
        options = {},
    }
    -- NOTE: Never call rained.effects.hasOption (throws UnreachableException on unsupported built-in options in v2.5.1).
    -- Instead enumerate valid option names via rained.effects.getOptions(name).
    local okOpts, optNames = pcall(rained.effects.getOptions, eff.name)
    if okOpts and type(optNames) == "table" then
        for _, optName in ipairs(optNames) do
            local okVal, val = pcall(eff.getOption, eff, optName)
            if okVal then
                info.options[optName] = val
            end
        end
    end
    return info
end

local function serializePropInfo(prop, idx)
    local rect = prop:getRect()
    local item = {
        index = idx,
        name = prop.name,
        depthOffset = prop.depthOffset,
        renderOrder = prop.renderOrder,
        variation = prop.variation,
        seed = prop.seed,
        renderTime = prop.renderTime,
        applyColor = prop.applyColor,
        customDepth = prop.customDepth,
        customColor = prop.customColor,
    }
    if rect then
        item.rect = rect
    else
        item.quad = prop:getQuad()
    end
    return item
end

-------------------------------------------------------------------------------
-- Status & Command handlers
-------------------------------------------------------------------------------
local function getStatusPayload()
    local major, minor, rev = rained.getApiVersion()
    local docs = {}
    local count = rained.getDocumentCount()
    for i = 1, count do
        local info = rained.getDocumentInfo(i)
        if info then
            docs[#docs + 1] = { index = i, name = info.name, filePath = info.filePath }
        end
    end

    local activeDoc = rained.getActiveDocument()
    local levelInfo = nil
    if rained.isDocumentOpen() and activeDoc ~= nil then
        levelInfo = {
            name = rained.level.name,
            filePath = rained.level.filePath,
            width = rained.level.width,
            height = rained.level.height,
            hasSunlight = rained.level.hasSunlight,
            hasWater = rained.level.hasWater,
            waterLevel = rained.level.waterLevel,
            isWaterInFront = rained.level.isWaterInFront,
            tileSeed = rained.level.tileSeed,
            cameraCount = rained.cameras.getCount(),
            effectCount = rained.effects.getCount(),
            propCount = #rained.props.getProps(),
        }
    end

    local viewInfo = nil
    if rained.view and rained.isDocumentOpen() then
        viewInfo = {
            viewX = rained.view.viewX,
            viewY = rained.view.viewY,
            viewZoom = rained.view.viewZoom,
            workLayer = rained.view.workLayer,
            palettesEnabled = rained.view.palettesEnabled,
            palette1 = rained.view.palette1,
            palette2 = rained.view.palette2,
            paletteMix = rained.view.paletteMix,
        }
    end

    return {
        alive = true,
        timestamp = os.time(),
        rainedVersion = rained.getVersion(),
        apiVersion = string.format("%d.%d.%d", major, minor, rev),
        bridgeVersion = "2.0.0",
        bridgeDir = BRIDGE_DIR,
        eventsDir = EVENTS_DIR,
        dataDir = rained.getDataDirectory(),
        activeDocument = activeDoc,
        documents = docs,
        level = levelInfo,
        view = viewInfo,
    }
end

local executeCommand

executeCommand = function(cmd, args, depth)
    args = args or {}
    depth = depth or 0

    if cmd == "ping" then
        return { pong = true, timestamp = os.time(), rainedVersion = rained.getVersion(), bridgeVersion = "2.0.0" }

    elseif cmd == "status" then
        return getStatusPayload()

    elseif cmd == "open_level" then
        assert(type(args.filePath) == "string" and #args.filePath > 0, "filePath is required")
        local diag = rained.openLevel(args.filePath, args.noHistory or false)
        return { opened = args.filePath, diagnostics = diag }

    elseif cmd == "reload_level" then
        return reloadLevelFromDisk(args.filePath, args.preserveView)

    elseif cmd == "new_level" then
        local w = math.floor(args.width or 72)
        local h = math.floor(args.height or 43)
        rained.newLevel(w, h, args.filePath)
        return { created = true, width = w, height = h, filePath = args.filePath }

    elseif cmd == "save_level" then
        assert(rained.isDocumentOpen(), "No active document open")
        local immediate = rained.level.save(args.path, { noOpen = args.noOpen or false, noHistory = args.noHistory or false })
        return { saved = immediate, path = args.path or rained.level.filePath }

    elseif cmd == "get_level_summary" then
        assert(rained.isDocumentOpen(), "No active document open")
        local w = rained.level.width
        local h = rained.level.height

        local cameras = {}
        local camCount = rained.cameras.getCount()
        for i = 1, camCount do
            local cam = rained.cameras.getCamera(i)
            if cam then
                cameras[#cameras + 1] = { index = i, x = cam.x, y = cam.y }
            end
        end

        local effects = {}
        local effCount = rained.effects.getCount()
        for i = 1, effCount do
            local eff = rained.effects.getEffect(i)
            if eff then
                effects[#effects + 1] = serializeEffectInfo(eff, i)
            end
        end

        local allProps = rained.props.getProps()
        local propLimit = math.max(0, math.min(200, math.floor(tonumber(args.propSampleLimit) or 50)))
        local propsSample = {}
        for i = 1, math.min(#allProps, propLimit) do
            propsSample[#propsSample + 1] = serializePropInfo(allProps[i], i)
        end

        local viewInfo = nil
        if rained.view then
            local cx, cy = getViewCenterCell()
            viewInfo = {
                viewX = rained.view.viewX,
                viewY = rained.view.viewY,
                viewZoom = rained.view.viewZoom,
                workLayer = rained.view.workLayer,
                centerCellX = cx,
                centerCellY = cy,
                palettesEnabled = rained.view.palettesEnabled,
                palette1 = rained.view.palette1,
                palette2 = rained.view.palette2,
                paletteMix = rained.view.paletteMix,
            }
        end

        local cellSlice = nil
        local sliceReq = type(args.slice) == "table" and args.slice
            or ((args.x1 ~= nil and args.y1 ~= nil and args.x2 ~= nil and args.y2 ~= nil) and args or nil)
        if sliceReq then
            local x1 = math.floor(tonumber(sliceReq.x1) or 0)
            local y1 = math.floor(tonumber(sliceReq.y1) or 0)
            local x2 = math.floor(tonumber(sliceReq.x2) or x1)
            local y2 = math.floor(tonumber(sliceReq.y2) or y1)
            if x1 > x2 then x1, x2 = x2, x1 end
            if y1 > y2 then y1, y2 = y2, y1 end
            x1 = math.max(0, math.min(w - 1, x1))
            x2 = math.max(0, math.min(w - 1, x2))
            y1 = math.max(0, math.min(h - 1, y1))
            y2 = math.max(0, math.min(h - 1, y2))
            local layer = math.max(1, math.min(3, math.floor(tonumber(sliceReq.layer) or 1)))
            local maxCells = math.max(1, math.min(4000, math.floor(tonumber(sliceReq.maxCells) or 2500)))
            local cells = {}
            local truncated = false
            for y = y1, y2 do
                for x = x1, x2 do
                    if #cells >= maxCells then
                        truncated = true
                        break
                    end
                    local headName = rained.cells.getTileData(x, y, layer)
                    local objs = rained.cells.getObjects(x, y, layer)
                    cells[#cells + 1] = {
                        x = x,
                        y = y,
                        geo = rained.cells.getGeo(x, y, layer),
                        material = rained.cells.getMaterial(x, y, layer),
                        objects = objs,
                        tileHead = headName,
                    }
                end
                if truncated then break end
            end
            cellSlice = {
                layer = layer,
                x1 = x1,
                y1 = y1,
                x2 = x2,
                y2 = y2,
                count = #cells,
                truncated = truncated,
                cells = cells,
            }
        end

        return {
            activeDocument = rained.getActiveDocument(),
            name = rained.level.name,
            filePath = rained.level.filePath,
            width = w,
            height = h,
            borders = {
                left = rained.level.borderLeft,
                top = rained.level.borderTop,
                right = rained.level.borderRight,
                bottom = rained.level.borderBottom,
            },
            env = {
                defaultMedium = rained.level.defaultMedium,
                hasSunlight = rained.level.hasSunlight,
                hasWater = rained.level.hasWater,
                waterLevel = rained.level.waterLevel,
                isWaterInFront = rained.level.isWaterInFront,
                tileSeed = rained.level.tileSeed,
            },
            cameras = cameras,
            effects = effects,
            propCount = #allProps,
            propsSample = propsSample,
            view = viewInfo,
            cellSlice = cellSlice,
        }

    elseif cmd == "set_cells" then
        assert(rained.isDocumentOpen(), "No active document open")
        assert(type(args.cells) == "table", "cells array is required")
        withHistory("cells", function()
            for _, c in ipairs(args.cells) do
                local x = math.floor(c.x)
                local y = math.floor(c.y)
                local layer = math.floor(c.layer or 1)
                if c.geo ~= nil then rained.cells.setGeo(x, y, layer, math.floor(c.geo)) end
                if c.material ~= nil then
                    if c.material == "" then rained.cells.setMaterial(x, y, layer, nil)
                    else rained.cells.setMaterial(x, y, layer, c.material) end
                end
                if type(c.setObjects) == "table" then
                    rained.cells.setObjects(x, y, layer, c.setObjects)
                end
                if type(c.addObjects) == "table" then
                    for _, objId in ipairs(c.addObjects) do
                        rained.cells.addObject(x, y, layer, math.floor(objId))
                    end
                end
                if type(c.removeObjects) == "table" then
                    for _, objId in ipairs(c.removeObjects) do
                        rained.cells.removeObject(x, y, layer, math.floor(objId))
                    end
                end
            end
        end)
        return { modified = #args.cells }

    elseif cmd == "place_tile" then
        assert(rained.isDocumentOpen(), "No active document open")
        withHistory("cells", function()
            rained.tiles.placeTile(args.tileName, math.floor(args.x), math.floor(args.y), math.floor(args.layer or 1), args.forceModifier)
        end)
        return { placed = args.tileName, x = args.x, y = args.y, layer = args.layer or 1 }

    elseif cmd == "delete_tile" then
        assert(rained.isDocumentOpen(), "No active document open")
        withHistory("cells", function()
            rained.tiles.deleteTile(math.floor(args.x), math.floor(args.y), math.floor(args.layer or 1), args.removeGeo or false)
        end)
        return { deleted = true, x = args.x, y = args.y, layer = args.layer or 1 }

    elseif cmd == "add_camera" then
        assert(rained.isDocumentOpen(), "No active document open")
        withHistory("cameras", function()
            local cam = rained.cameras.newCamera(args.x or 1, args.y or 1)
            rained.cameras.addCamera(cam)
        end)
        return { cameraCount = rained.cameras.getCount() }

    elseif cmd == "set_env" then
        assert(rained.isDocumentOpen(), "No active document open")
        withHistory("properties", function()
            if args.defaultMedium ~= nil then rained.level.defaultMedium = args.defaultMedium end
            if args.hasSunlight ~= nil then rained.level.hasSunlight = args.hasSunlight end
            if args.hasWater ~= nil then rained.level.hasWater = args.hasWater end
            if args.waterLevel ~= nil then rained.level.waterLevel = math.floor(args.waterLevel) end
            if args.isWaterInFront ~= nil then rained.level.isWaterInFront = args.isWaterInFront end
            if args.tileSeed ~= nil then rained.level.tileSeed = math.floor(args.tileSeed) end
        end)
        return { ok = true }

    elseif cmd == "set_view" then
        assert(rained.view ~= nil, "View module unavailable")
        assert(rained.isDocumentOpen(), "No active document open")
        if args.viewX ~= nil then rained.view.viewX = args.viewX end
        if args.viewY ~= nil then rained.view.viewY = args.viewY end
        if args.viewZoom ~= nil then rained.view.viewZoom = args.viewZoom end
        if args.workLayer ~= nil then rained.view.workLayer = math.floor(args.workLayer) end
        if args.palettesEnabled ~= nil then rained.view.palettesEnabled = args.palettesEnabled end
        if args.palette1 ~= nil then rained.view.palette1 = math.floor(args.palette1) end
        if args.palette2 ~= nil then rained.view.palette2 = math.floor(args.palette2) end
        if args.paletteMix ~= nil then rained.view.paletteMix = tonumber(args.paletteMix) end
        if args.geoLayer1 ~= nil then rained.view.geoLayer1 = args.geoLayer1 end
        if args.geoLayer2 ~= nil then rained.view.geoLayer2 = args.geoLayer2 end
        if args.geoLayer3 ~= nil then rained.view.geoLayer3 = args.geoLayer3 end
        return {
            viewX = rained.view.viewX,
            viewY = rained.view.viewY,
            viewZoom = rained.view.viewZoom,
            workLayer = rained.view.workLayer,
        }

    elseif cmd == "focus_cell" then
        assert(rained.view ~= nil, "View module unavailable")
        assert(rained.isDocumentOpen(), "No active document open")
        local x = tonumber(args.x)
        local y = tonumber(args.y)
        assert(x ~= nil and y ~= nil, "focus_cell requires numeric 'x' and 'y'")

        local targetZoom = args.zoom or args.viewZoom
        if targetZoom ~= nil then
            rained.view.viewZoom = math.max(0.05, tonumber(targetZoom))
        end
        local targetLayer = args.workLayer or args.layer
        if targetLayer ~= nil then
            rained.view.workLayer = math.max(1, math.min(3, math.floor(tonumber(targetLayer))))
        end

        local cellSize = rained.level.cellSize or 20
        local zoom = rained.view.viewZoom
        if not zoom or zoom <= 0 then zoom = 1.0 end
        local vpW = tonumber(args.viewportWidth) or DEFAULT_VIEWPORT_W
        local vpH = tonumber(args.viewportHeight) or DEFAULT_VIEWPORT_H

        rained.view.viewX = (x + 0.5) * cellSize - (vpW / (2.0 * zoom))
        rained.view.viewY = (y + 0.5) * cellSize - (vpH / (2.0 * zoom))

        return {
            focused = { x = x, y = y },
            viewX = rained.view.viewX,
            viewY = rained.view.viewY,
            viewZoom = rained.view.viewZoom,
            workLayer = rained.view.workLayer,
        }

    elseif cmd == "add_effect" then
        assert(rained.isDocumentOpen(), "No active document open")
        local name = args.name or args.effectName
        assert(type(name) == "string" and #name > 0, "Effect 'name' is required")
        assert(rained.effects.isInstalled(name), "Effect '" .. name .. "' is not installed in Rained")

        local effRef = nil
        withHistory("effects", function()
            local eff = rained.effects.newEffect(name)
            if args.index ~= nil then
                rained.effects.addEffect(eff, math.floor(tonumber(args.index)))
            else
                rained.effects.addEffect(eff)
            end
            if type(args.options) == "table" then
                for k, v in pairs(args.options) do
                    eff:setOption(tostring(k), v)
                end
            end
            local w = rained.level.width
            local h = rained.level.height
            if args.fill ~= nil then
                local fillVal = tonumber(args.fill) or 0
                for rx = 0, w - 1 do
                    for ry = 0, h - 1 do
                        eff:setMatrixValue(rx, ry, fillVal)
                    end
                end
            end
            if type(args.rect) == "table" then
                local rx1 = math.max(0, math.min(w - 1, math.floor(tonumber(args.rect.x1) or 0)))
                local ry1 = math.max(0, math.min(h - 1, math.floor(tonumber(args.rect.y1) or 0)))
                local rx2 = math.max(0, math.min(w - 1, math.floor(tonumber(args.rect.x2) or rx1)))
                local ry2 = math.max(0, math.min(h - 1, math.floor(tonumber(args.rect.y2) or ry1)))
                if rx1 > rx2 then rx1, rx2 = rx2, rx1 end
                if ry1 > ry2 then ry1, ry2 = ry2, ry1 end
                local val = tonumber(args.rect.value) or 100
                for rx = rx1, rx2 do
                    for ry = ry1, ry2 do
                        eff:setMatrixValue(rx, ry, val)
                    end
                end
            end
            effRef = eff
        end)

        return {
            added = true,
            name = effRef.name,
            index = effRef.index,
            effectCount = rained.effects.getCount(),
        }

    elseif cmd == "paint_effect_rect" then
        assert(rained.isDocumentOpen(), "No active document open")
        local eff, idx = findEffect(args)
        local created = false
        if not eff then
            if args.createIfMissing and (args.name or args.effectName) then
                local name = args.name or args.effectName
                assert(rained.effects.isInstalled(name), "Effect '" .. name .. "' is not installed in Rained")
                created = true
            else
                error("Effect not found: " .. tostring(args.name or args.effectName or args.index))
            end
        end

        local w = rained.level.width
        local h = rained.level.height
        local x1 = math.floor(tonumber(args.x1 or args.x) or 0)
        local y1 = math.floor(tonumber(args.y1 or args.y) or 0)
        local x2 = math.floor(tonumber(args.x2) or (args.width and (x1 + tonumber(args.width) - 1)) or x1)
        local y2 = math.floor(tonumber(args.y2) or (args.height and (y1 + tonumber(args.height) - 1)) or y1)
        if x1 > x2 then x1, x2 = x2, x1 end
        if y1 > y2 then y1, y2 = y2, y1 end
        x1 = math.max(0, math.min(w - 1, x1))
        x2 = math.max(0, math.min(w - 1, x2))
        y1 = math.max(0, math.min(h - 1, y1))
        y2 = math.max(0, math.min(h - 1, y2))
        local val = tonumber(args.value)
        if val == nil then val = 100 end

        local painted = 0
        withHistory("effects", function()
            if created then
                eff = rained.effects.newEffect(args.name or args.effectName)
                rained.effects.addEffect(eff)
                idx = eff.index
            end
            for rx = x1, x2 do
                for ry = y1, y2 do
                    eff:setMatrixValue(rx, ry, val)
                    painted = painted + 1
                end
            end
        end)

        return {
            painted = true,
            created = created,
            name = eff.name,
            index = eff.index or idx,
            x1 = x1,
            y1 = y1,
            x2 = x2,
            y2 = y2,
            value = val,
            cellsPainted = painted,
        }

    elseif cmd == "remove_effect" then
        assert(rained.isDocumentOpen(), "No active document open")
        local removed = 0
        withHistory("effects", function()
            if args.index ~= nil then
                local idx = math.floor(tonumber(args.index))
                assert(idx >= 1 and idx <= rained.effects.getCount(), "Effect index out of range: " .. tostring(idx))
                rained.effects.removeEffect(idx)
                removed = 1
            else
                local targetName = args.name or args.effectName
                assert(type(targetName) == "string" and #targetName > 0, "Effect 'index' or 'name' is required")
                local removeAll = args.all == true
                for i = rained.effects.getCount(), 1, -1 do
                    if rained.effects.getEffectName(i) == targetName then
                        rained.effects.removeEffect(i)
                        removed = removed + 1
                        if not removeAll then break end
                    end
                end
            end
        end)
        return { removed = removed, effectCount = rained.effects.getCount() }

    elseif cmd == "add_prop" then
        assert(rained.isDocumentOpen(), "No active document open")
        local name = args.name or args.propName
        assert(type(name) == "string" and #name > 0, "Prop 'name' is required")
        local propInfo = rained.props.getPropInfo(name)
        assert(propInfo ~= nil, "Prop '" .. name .. "' is not installed in Rained PropDatabase")

        local propRef = nil
        withHistory("props", function()
            local prop
            if type(args.quad) == "table" and #args.quad == 4 then
                prop = rained.props.newProp(name, args.quad)
            else
                local cx = tonumber(args.x or args.centerX)
                local cy = tonumber(args.y or args.centerY)
                assert(cx ~= nil and cy ~= nil, "add_prop requires 'x'/'y' (tile coords) or 4-vertex 'quad'")
                local pw = tonumber(args.width) or 4
                local ph = tonumber(args.height) or 4
                prop = rained.props.newProp(name, cx, cy, pw, ph)
                local rot = args.rotation
                if rot == nil and args.rotationDeg ~= nil then
                    rot = math.rad(tonumber(args.rotationDeg))
                end
                if rot ~= nil then
                    prop:setRect({ x = cx, y = cy, width = pw, height = ph, rotation = tonumber(rot) })
                end
            end

            if args.depthOffset ~= nil then prop.depthOffset = math.floor(tonumber(args.depthOffset)) end
            if args.renderOrder ~= nil then prop.renderOrder = math.floor(tonumber(args.renderOrder)) end
            if args.seed ~= nil then prop.seed = math.floor(tonumber(args.seed)) end
            if args.renderTime ~= nil then prop.renderTime = tostring(args.renderTime) end
            if args.variation ~= nil then prop.variation = math.floor(tonumber(args.variation)) end
            if args.applyColor ~= nil then prop.applyColor = args.applyColor == true end
            if args.customDepth ~= nil and prop.hasCustomDepth then
                prop.customDepth = math.floor(tonumber(args.customDepth))
            end
            if args.customColor ~= nil and prop.hasCustomColor then
                if args.customColor == "" then prop.customColor = nil
                else prop.customColor = tostring(args.customColor) end
            end
            if args.flipX == true then prop:flipX() end
            if args.flipY == true then prop:flipY() end

            rained.props.addProp(prop)
            propRef = prop
        end)

        local total = #rained.props.getProps()
        return {
            added = true,
            name = propRef.name,
            index = total,
            propCount = total,
            depthOffset = propRef.depthOffset,
            rect = propRef:getRect(),
        }

    elseif cmd == "remove_prop" then
        assert(rained.isDocumentOpen(), "No active document open")
        local props = rained.props.getProps()
        local beforeCount = #props
        local targets = {}

        if args.index ~= nil then
            local idx = math.floor(tonumber(args.index))
            assert(idx >= 1 and idx <= beforeCount, "Prop index out of range: " .. tostring(idx) .. " (count=" .. tostring(beforeCount) .. ")")
            targets[#targets + 1] = props[idx]
        else
            local targetName = args.name or args.propName
            assert(type(targetName) == "string" and #targetName > 0, "Prop 'index' or 'name' is required")
            local removeAll = args.all == true
            for i = beforeCount, 1, -1 do
                if props[i].name == targetName then
                    targets[#targets + 1] = props[i]
                    if not removeAll then break end
                end
            end
        end

        if #targets > 0 then
            withHistory("props", function()
                for _, p in ipairs(targets) do
                    rained.props.removeProp(p)
                end
            end)
        end

        local afterCount = #rained.props.getProps()
        return {
            removed = math.max(0, beforeCount - afterCount),
            propCount = afterCount,
        }

    elseif cmd == "batch" then
        assert(depth < 3, "Maximum batch nesting depth exceeded")
        assert(type(args.commands) == "table", "batch requires 'commands' array")
        local stopOnError = (args.stopOnError ~= false)
        local results = {}
        local allOk = true

        for i, item in ipairs(args.commands) do
            assert(type(item) == "table" and type(item.command) == "string", "Invalid batch command at index " .. tostring(i))
            local stepOk, stepRes = pcall(executeCommand, item.command, item.args or {}, depth + 1)
            if not stepOk then
                allOk = false
                if stopOnError then
                    error("Batch step #" .. tostring(i) .. " (" .. item.command .. ") failed: " .. tostring(stepRes))
                end
                results[#results + 1] = {
                    index = i,
                    command = item.command,
                    ok = false,
                    error = tostring(stepRes),
                }
            else
                results[#results + 1] = {
                    index = i,
                    command = item.command,
                    ok = true,
                    result = stepRes,
                }
            end
        end

        return {
            count = #results,
            allOk = allOk,
            results = results,
        }

    elseif cmd == "alert" then
        rained.alert(tostring(args.message or "MCP Bridge"))
        return { alerted = true }

    else
        error("Unknown bridge command: " .. tostring(cmd))
    end
end

-------------------------------------------------------------------------------
-- Frame polling loop via rained.onUpdate
-------------------------------------------------------------------------------
local pollAccum = 0
local heartbeatAccum = 2.0

local function processRequests()
    local files = {}
    local ok, iter = pcall(os.listfiles, REQ_DIR, "*.json")
    if not ok then return end
    for fullPath in iter do
        files[#files + 1] = fullPath
    end
    table.sort(files)

    for _, reqPath in ipairs(files) do
        local raw = readFile(reqPath)
        os.remove(reqPath)
        if raw and #raw > 0 then
            local decOk, req = pcall(json.decode, raw)
            if decOk and type(req) == "table" and req.id then
                local execOk, resOrErr = pcall(executeCommand, req.command, req.args, 0)
                local payload = {
                    id = req.id,
                    ok = execOk,
                    timestamp = os.time(),
                }
                if execOk then
                    payload.result = resOrErr
                else
                    payload.error = tostring(resOrErr)
                end
                local resPath = RES_DIR .. SEP .. tostring(req.id) .. ".json"
                writeFileAtomic(resPath, json.encode(payload))
            end
        end
    end
end

rained.onUpdate(function(dt)
    pollAccum = pollAccum + dt
    heartbeatAccum = heartbeatAccum + dt

    if pollAccum >= 0.1 then
        pollAccum = 0
        pcall(processRequests)
    end

    if heartbeatAccum >= 2.0 then
        heartbeatAccum = 0
        pcall(function()
            writeFileAtomic(STATUS_PATH, json.encode(getStatusPayload()))
        end)
    end
end)

-------------------------------------------------------------------------------
-- In-Rained User Menu Commands (Edit > ...)
-------------------------------------------------------------------------------
rained.registerCommand({
    name = "MCP Bridge: Show Status",
    requiresLevel = false,
    autoHistory = false,
    callback = function()
        rained.alert("MCP Bridge v2.0 active at: " .. BRIDGE_DIR)
    end
})

rained.registerCommand({
    name = "MCP Bridge: Save & Notify Agent",
    requiresLevel = true,
    autoHistory = false,
    callback = function()
        local levelName = rained.level.name
        local currentPath = rained.level.filePath
        rained.level.save(currentPath, {
            callback = function(savedPath, immediate)
                local finalPath = (savedPath and #savedPath > 0) and savedPath or currentPath
                if finalPath and #finalPath > 0 then
                    emitEvent("user_saved", {
                        filePath = finalPath,
                        levelName = levelName,
                        immediate = immediate,
                    })
                    rained.alert("MCP Bridge: Saved & notified agent (" .. tostring(levelName) .. ")")
                else
                    rained.alert("MCP Bridge: Save cancelled")
                end
            end
        })
    end
})

rained.registerCommand({
    name = "MCP Bridge: Drop Review Pin at View Center",
    requiresLevel = true,
    autoHistory = false,
    callback = function()
        local cx, cy = getViewCenterCell()
        local layer = (rained.view and rained.view.workLayer) or 1
        local fp = rained.level.filePath or ""
        local ok, ev, err = emitEvent("user_pin", {
            filePath = fp,
            levelName = rained.level.name,
            x = cx,
            y = cy,
            layer = layer,
        })
        if ok then
            rained.alert(string.format("MCP Bridge: Review pin dropped at (%d, %d) L%d", cx, cy, layer))
        else
            rained.alert("MCP Bridge: Failed to write review pin: " .. tostring(err))
        end
    end
})

rained.registerCommand({
    name = "MCP Bridge: Reload Active Room From Disk",
    requiresLevel = true,
    autoHistory = false,
    callback = function()
        local ok, resOrErr = pcall(reloadLevelFromDisk, nil, true)
        if ok then
            rained.alert("MCP Bridge: Reloaded " .. tostring(rained.level.name) .. " from disk")
        else
            rained.alert("MCP Bridge: Reload failed — " .. tostring(resOrErr))
        end
    end
})

print("[rained-mcp-bridge] Live IPC bridge v2.0 initialized at " .. BRIDGE_DIR)
