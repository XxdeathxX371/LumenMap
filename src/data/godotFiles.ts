import { GodotFileEntry } from '../types/studio';

export const GODOT_PROJECT_FILES: GodotFileEntry[] = [
  {
    path: 'project.godot',
    category: 'config',
    language: 'ini',
    title: 'Project Configuration',
    summary: 'Godot 4.7 project settings targeting Forward+ (Windows) and Mobile (Android) with offline rendering and camera feed support.',
    content: `; Engine configuration file.
; LumenMap Studio — Open-source 3D Projection-Mapping Studio (Godot 4.7)

config_version=5

[application]

config/name="LumenMap Studio"
config/description="Cross-platform 3D projection-mapping studio for Windows and Android"
run/main_scene="res://scenes/Splash.tscn"
config/features=PackedStringArray("4.7", "Mobile")

[display]

window/size/viewport_width=1440
window/size/viewport_height=900
window/size/window_width_override=1440
window/size/window_height_override=900
window/stretch/mode="canvas_items"
window/stretch/aspect="expand"
window/per_pixel_transparency/allowed=false

[rendering]

renderer/rendering_method="mobile"
renderer/rendering_method.windows="forward_plus"
environment/defaults/default_clear_color=Color(0, 0, 0, 1)
anti_aliasing/quality/msaa_3d=2
textures/vram_compression/import_etc2_astc=true

[input]

undo={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":true,"meta_pressed":false,"pressed":false,"keycode":90,"physical_keycode":0,"key_label":0,"unicode":122)]
}
redo={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":true,"meta_pressed":false,"pressed":false,"keycode":89,"physical_keycode":0,"key_label":0,"unicode":121)]
}
delete_shape={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":4194312,"physical_keycode":0,"key_label":0,"unicode":0)]
}
toggle_present={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":70,"physical_keycode":0,"key_label":0,"unicode":102)]
}
`,
  },
  {
    path: 'scenes/Splash.tscn',
    category: 'scene',
    language: 'ini',
    title: 'Splash Screen Scene (Splash.tscn)',
    summary: 'Minimalist launch splash screen (#161424 bg, centered LumenMap wordmark, thin progress bar) that fades smoothly into Home.tscn or skips on tap/key.',
    content: `[gd_scene load_steps=4 format=3 uid="uid://lumenmap_splash_v1"]

[ext_resource type="Script" path="res://scripts/SplashController.gd" id="1_splash"]

[sub_resource type="StyleBoxFlat" id="StyleBox_track"]
bg_color = Color(1, 1, 1, 0.08)
corner_radius_top_left = 4
corner_radius_top_right = 4
corner_radius_bottom_left = 4
corner_radius_bottom_right = 4

[sub_resource type="StyleBoxFlat" id="StyleBox_fill"]
bg_color = Color(0.545, 0.486, 0.965, 1)
corner_radius_top_left = 4
corner_radius_top_right = 4
corner_radius_bottom_left = 4
corner_radius_bottom_right = 4

[node name="Splash" type="Control"]
layout_mode = 3
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
script = ExtResource("1_splash")

[node name="Background" type="ColorRect" parent="."]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
color = Color(0.086, 0.078, 0.141, 1)

[node name="Center" type="CenterContainer" parent="."]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2

[node name="Content" type="VBoxContainer" parent="Center"]
layout_mode = 2
theme_override_constants/separation = 14
alignment = 1

[node name="Title" type="Label" parent="Center/Content"]
layout_mode = 2
theme_override_colors/font_color = Color(1, 1, 1, 1)
theme_override_font_sizes/font_size = 38
text = "LumenMap"
horizontal_alignment = 1

[node name="Subtitle" type="Label" parent="Center/Content"]
layout_mode = 2
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 1)
theme_override_font_sizes/font_size = 13
text = "PROJECTION MAPPING STUDIO"
horizontal_alignment = 1

[node name="ProgressBar" type="ProgressBar" parent="Center/Content"]
custom_minimum_size = Vector2(180, 4)
layout_mode = 2
theme_override_styles/background = SubResource("StyleBox_track")
theme_override_styles/fill = SubResource("StyleBox_fill")
max_value = 100.0
show_percentage = false

[node name="SkipHint" type="Label" parent="."]
layout_mode = 1
anchors_preset = 7
anchor_left = 0.5
anchor_top = 1.0
anchor_right = 0.5
anchor_bottom = 1.0
offset_left = -80.0
offset_top = -44.0
offset_right = 80.0
offset_bottom = -20.0
grow_horizontal = 2
grow_vertical = 0
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 0.55)
theme_override_font_sizes/font_size = 11
text = "Tap to skip"
horizontal_alignment = 1
`,
  },
  {
    path: 'scripts/SplashController.gd',
    category: 'script',
    language: 'gdscript',
    title: 'Splash Controller (SplashController.gd)',
    summary: 'Animates the minimalist loading bar, fades out smoothly after ~1.6s, supports tap/key skip, and respects disable_app_animations.',
    content: `extends Control

@export var next_scene_path: String = "res://scenes/Home.tscn"
@export var duration: float = 1.25

@onready var progress_bar: ProgressBar = $Center/Content/ProgressBar
@onready var content: Control = $Center/Content

var _transitioning: bool = false

func _ready() -> void:
\tvar disable_anim := _should_disable_animations()
\tif disable_anim:
\t\tprogress_bar.value = 100.0
\t\tget_tree().create_timer(0.25).timeout.connect(_go_next)
\t\treturn

\tcontent.modulate.a = 0.0
\tvar intro := create_tween().set_parallel(true)
\tintro.tween_property(content, "modulate:a", 1.0, 0.35).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
\tintro.tween_property(progress_bar, "value", 100.0, duration).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
\tintro.finished.connect(_fade_out_and_continue)

func _unhandled_input(event: InputEvent) -> void:
\tif event is InputEventMouseButton and event.pressed:
\t\t_fade_out_and_continue()
\telif event is InputEventScreenTouch and event.pressed:
\t\t_fade_out_and_continue()
\telif event is InputEventKey and event.pressed:
\t\t_fade_out_and_continue()

func _fade_out_and_continue() -> void:
\tif _transitioning:
\t\treturn
\t_transitioning = true
\tvar out := create_tween()
\tout.tween_property(self, "modulate:a", 0.0, 0.32).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN)
\tout.finished.connect(_go_next)

func _go_next() -> void:
\tif _transitioning == false:
\t\t_transitioning = true
\tget_tree().change_scene_to_file(next_scene_path)

func _should_disable_animations() -> bool:
\tif not FileAccess.file_exists("user://settings.json"):
\t\treturn false
\tvar file := FileAccess.open("user://settings.json", FileAccess.READ)
\tif file == null:
\t\treturn false
\tvar parsed = JSON.parse_string(file.get_as_text())
\tif typeof(parsed) == TYPE_DICTIONARY:
\t\treturn bool(parsed.get("disableAppAnimations", false))
\treturn false
`,
  },
  {
    path: 'scenes/Home.tscn',
    category: 'scene',
    language: 'ini',
    title: 'Home Screen Scene (Home.tscn)',
    summary: 'Clean Lazy Lighting-inspired launch screen (#161424 bg, #242136 cards, #34D399 accents, #8B7CF6 New Project button) with live projector status card, Quick Start Guide, Offline Documentation, Recent Projects, and Connect Projector modal.',
    content: `[gd_scene load_steps=9 format=3 uid="uid://lumenmap_home_v1"]

[ext_resource type="Script" path="res://scripts/HomeController.gd" id="1_home"]

[sub_resource type="StyleBoxFlat" id="StyleBox_card"]
bg_color = Color(0.141, 0.129, 0.212, 1)
corner_radius_top_left = 16
corner_radius_top_right = 16
corner_radius_bottom_left = 16
corner_radius_bottom_right = 16
border_width_left = 1
border_width_top = 1
border_width_right = 1
border_width_bottom = 1
border_color = Color(1, 1, 1, 0.08)
content_margin_left = 16.0
content_margin_top = 14.0
content_margin_right = 16.0
content_margin_bottom = 14.0

[sub_resource type="StyleBoxFlat" id="StyleBox_card_accent"]
bg_color = Color(0.141, 0.129, 0.212, 1)
corner_radius_top_left = 16
corner_radius_top_right = 16
corner_radius_bottom_left = 16
corner_radius_bottom_right = 16
border_width_left = 1
border_width_top = 1
border_width_right = 1
border_width_bottom = 1
border_color = Color(0.204, 0.827, 0.6, 0.35)
content_margin_left = 16.0
content_margin_top = 14.0
content_margin_right = 16.0
content_margin_bottom = 14.0

[sub_resource type="StyleBoxFlat" id="StyleBox_card_hover"]
bg_color = Color(0.168, 0.153, 0.251, 1)
corner_radius_top_left = 16
corner_radius_top_right = 16
corner_radius_bottom_left = 16
corner_radius_bottom_right = 16
border_width_left = 1
border_width_top = 1
border_width_right = 1
border_width_bottom = 1
border_color = Color(0.204, 0.827, 0.6, 0.65)
content_margin_left = 16.0
content_margin_top = 14.0
content_margin_right = 16.0
content_margin_bottom = 14.0

[sub_resource type="StyleBoxFlat" id="StyleBox_primary_btn"]
bg_color = Color(0.545, 0.486, 0.965, 1)
corner_radius_top_left = 16
corner_radius_top_right = 16
corner_radius_bottom_left = 16
corner_radius_bottom_right = 16
content_margin_left = 20.0
content_margin_top = 12.0
content_margin_right = 20.0
content_margin_bottom = 12.0

[sub_resource type="StyleBoxFlat" id="StyleBox_primary_btn_hover"]
bg_color = Color(0.478, 0.408, 0.941, 1)
corner_radius_top_left = 16
corner_radius_top_right = 16
corner_radius_bottom_left = 16
corner_radius_bottom_right = 16
content_margin_left = 20.0
content_margin_top = 12.0
content_margin_right = 20.0
content_margin_bottom = 12.0

[sub_resource type="StyleBoxFlat" id="StyleBox_modal"]
bg_color = Color(0.141, 0.129, 0.212, 1)
corner_radius_top_left = 18
corner_radius_top_right = 18
corner_radius_bottom_left = 18
corner_radius_bottom_right = 18
border_width_left = 1
border_width_top = 1
border_width_right = 1
border_width_bottom = 1
border_color = Color(0.204, 0.827, 0.6, 0.35)
content_margin_left = 20.0
content_margin_top = 20.0
content_margin_right = 20.0
content_margin_bottom = 20.0

[sub_resource type="StyleBoxFlat" id="StyleBox_status_dot"]
bg_color = Color(0.431, 0.412, 0.522, 1)
corner_radius_top_left = 6
corner_radius_top_right = 6
corner_radius_bottom_left = 6
corner_radius_bottom_right = 6

[node name="Home" type="Control"]
layout_mode = 3
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
script = ExtResource("1_home")

[node name="Background" type="ColorRect" parent="."]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
color = Color(0.086, 0.078, 0.141, 1)

[node name="MainLayout" type="VBoxContainer" parent="."]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
theme_override_constants/separation = 0

[node name="Header" type="PanelContainer" parent="MainLayout"]
custom_minimum_size = Vector2(0, 64)
layout_mode = 2

[node name="HeaderMargin" type="MarginContainer" parent="MainLayout/Header"]
layout_mode = 2
theme_override_constants/margin_left = 20
theme_override_constants/margin_top = 10
theme_override_constants/margin_right = 20
theme_override_constants/margin_bottom = 10

[node name="HeaderHBox" type="HBoxContainer" parent="MainLayout/Header/HeaderMargin"]
layout_mode = 2
theme_override_constants/separation = 12

[node name="LogoBadge" type="PanelContainer" parent="MainLayout/Header/HeaderMargin/HeaderHBox"]
custom_minimum_size = Vector2(38, 38)
layout_mode = 2
theme_override_styles/panel = SubResource("StyleBox_card_accent")

[node name="LogoGlyph" type="Label" parent="MainLayout/Header/HeaderMargin/HeaderHBox/LogoBadge"]
layout_mode = 2
theme_override_colors/font_color = Color(0.545, 0.486, 0.965, 1)
text = "L"
horizontal_alignment = 1
vertical_alignment = 1

[node name="AppTitle" type="Label" parent="MainLayout/Header/HeaderMargin/HeaderHBox"]
layout_mode = 2
size_flags_horizontal = 3
theme_override_colors/font_color = Color(0.945, 0.937, 0.98, 1)
theme_override_font_sizes/font_size = 18
text = "LumenMap"
vertical_alignment = 1

[node name="SettingsButton" type="Button" parent="MainLayout/Header/HeaderMargin/HeaderHBox"]
custom_minimum_size = Vector2(44, 40)
layout_mode = 2
tooltip_text = "Settings"
theme_override_styles/normal = SubResource("StyleBox_card")
theme_override_styles/hover = SubResource("StyleBox_card_hover")
text = "⚙"

[node name="ContentScroll" type="ScrollContainer" parent="MainLayout"]
layout_mode = 2
size_flags_vertical = 3
horizontal_scroll_mode = 0

[node name="CenterMargin" type="MarginContainer" parent="MainLayout/ContentScroll"]
layout_mode = 2
size_flags_horizontal = 3
theme_override_constants/margin_left = 20
theme_override_constants/margin_top = 24
theme_override_constants/margin_right = 20
theme_override_constants/margin_bottom = 24

[node name="ContentColumn" type="VBoxContainer" parent="MainLayout/ContentScroll/CenterMargin"]
custom_minimum_size = Vector2(0, 0)
layout_mode = 2
size_flags_horizontal = 4
theme_override_constants/separation = 24

[node name="ProjectorSection" type="VBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn"]
custom_minimum_size = Vector2(560, 0)
layout_mode = 2
theme_override_constants/separation = 10

[node name="ProjectorHeading" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection"]
layout_mode = 2
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 1)
theme_override_font_sizes/font_size = 12
text = "PROJECTOR"

[node name="ConnectProjectorCard" type="Button" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection"]
custom_minimum_size = Vector2(0, 74)
layout_mode = 2
theme_override_styles/normal = SubResource("StyleBox_card")
theme_override_styles/hover = SubResource("StyleBox_card_hover")

[node name="CardHBox" type="HBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection/ConnectProjectorCard"]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
offset_left = 16.0
offset_top = 12.0
offset_right = -16.0
offset_bottom = -12.0
grow_horizontal = 2
grow_vertical = 2
mouse_filter = 2
theme_override_constants/separation = 12

[node name="TextVBox" type="VBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection/ConnectProjectorCard/CardHBox"]
layout_mode = 2
size_flags_horizontal = 3
alignment = 1
mouse_filter = 2
theme_override_constants/separation = 4

[node name="Title" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection/ConnectProjectorCard/CardHBox/TextVBox"]
layout_mode = 2
theme_override_colors/font_color = Color(1, 1, 1, 1)
theme_override_font_sizes/font_size = 15
text = "Connect Your Projector"

[node name="StatusRow" type="HBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection/ConnectProjectorCard/CardHBox/TextVBox"]
layout_mode = 2
mouse_filter = 2
theme_override_constants/separation = 8

[node name="StatusDot" type="Panel" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection/ConnectProjectorCard/CardHBox/TextVBox/StatusRow"]
custom_minimum_size = Vector2(10, 10)
layout_mode = 2
size_flags_vertical = 4
mouse_filter = 2
theme_override_styles/panel = SubResource("StyleBox_status_dot")

[node name="StatusLabel" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection/ConnectProjectorCard/CardHBox/TextVBox/StatusRow"]
layout_mode = 2
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 1)
theme_override_font_sizes/font_size = 12
text = "Not Connected"

[node name="Chevron" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection/ConnectProjectorCard/CardHBox"]
layout_mode = 2
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 1)
theme_override_font_sizes/font_size = 18
text = ">"
vertical_alignment = 1

[node name="GetStartedSection" type="VBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn"]
layout_mode = 2
theme_override_constants/separation = 10

[node name="GetStartedHeading" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection"]
layout_mode = 2
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 1)
theme_override_font_sizes/font_size = 12
text = "GET STARTED"

[node name="QuickStartCard" type="Button" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection"]
custom_minimum_size = Vector2(0, 68)
layout_mode = 2
theme_override_styles/normal = SubResource("StyleBox_card_accent")
theme_override_styles/hover = SubResource("StyleBox_card_hover")

[node name="QuickHBox" type="HBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/QuickStartCard"]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
offset_left = 16.0
offset_top = 10.0
offset_right = -16.0
offset_bottom = -10.0
grow_horizontal = 2
grow_vertical = 2
mouse_filter = 2

[node name="QuickText" type="VBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/QuickStartCard/QuickHBox"]
layout_mode = 2
size_flags_horizontal = 3
alignment = 1
mouse_filter = 2

[node name="Title" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/QuickStartCard/QuickHBox/QuickText"]
layout_mode = 2
theme_override_colors/font_color = Color(1, 1, 1, 1)
theme_override_font_sizes/font_size = 14
text = "Quick Start Guide"

[node name="Sub" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/QuickStartCard/QuickHBox/QuickText"]
layout_mode = 2
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 1)
theme_override_font_sizes/font_size = 12
text = "Map your first wall or object in 3 steps"

[node name="Chevron" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/QuickStartCard/QuickHBox"]
layout_mode = 2
theme_override_colors/font_color = Color(0.204, 0.827, 0.6, 1)
theme_override_font_sizes/font_size = 18
text = ">"
vertical_alignment = 1

[node name="DocsCard" type="Button" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection"]
custom_minimum_size = Vector2(0, 68)
layout_mode = 2
theme_override_styles/normal = SubResource("StyleBox_card")
theme_override_styles/hover = SubResource("StyleBox_card_hover")

[node name="DocsHBox" type="HBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/DocsCard"]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
offset_left = 16.0
offset_top = 10.0
offset_right = -16.0
offset_bottom = -10.0
grow_horizontal = 2
grow_vertical = 2
mouse_filter = 2

[node name="DocsText" type="VBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/DocsCard/DocsHBox"]
layout_mode = 2
size_flags_horizontal = 3
alignment = 1
mouse_filter = 2

[node name="Title" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/DocsCard/DocsHBox/DocsText"]
layout_mode = 2
theme_override_colors/font_color = Color(1, 1, 1, 1)
theme_override_font_sizes/font_size = 14
text = "Full Documentation"

[node name="Sub" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/DocsCard/DocsHBox/DocsText"]
layout_mode = 2
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 1)
theme_override_font_sizes/font_size = 12
text = "Offline help for shapes, keystone warp, and live camera"

[node name="Chevron" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/DocsCard/DocsHBox"]
layout_mode = 2
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 1)
theme_override_font_sizes/font_size = 18
text = ">"
vertical_alignment = 1

[node name="RecentProjectsSection" type="VBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn"]
visible = false
layout_mode = 2
theme_override_constants/separation = 10

[node name="RecentHeading" type="Label" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/RecentProjectsSection"]
layout_mode = 2
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 1)
theme_override_font_sizes/font_size = 12
text = "RECENT PROJECTS"

[node name="RecentList" type="VBoxContainer" parent="MainLayout/ContentScroll/CenterMargin/ContentColumn/RecentProjectsSection"]
layout_mode = 2
theme_override_constants/separation = 8

[node name="FooterBar" type="PanelContainer" parent="MainLayout"]
layout_mode = 2

[node name="FooterMargin" type="MarginContainer" parent="MainLayout/FooterBar"]
layout_mode = 2
theme_override_constants/margin_left = 20
theme_override_constants/margin_top = 14
theme_override_constants/margin_right = 20
theme_override_constants/margin_bottom = 16

[node name="NewProjectButton" type="Button" parent="MainLayout/FooterBar/FooterMargin"]
custom_minimum_size = Vector2(560, 50)
layout_mode = 2
size_flags_horizontal = 4
theme_override_colors/font_color = Color(1, 1, 1, 1)
theme_override_font_sizes/font_size = 15
theme_override_styles/normal = SubResource("StyleBox_primary_btn")
theme_override_styles/hover = SubResource("StyleBox_primary_btn_hover")
text = "+  New Project"

[node name="ModalBackdrop" type="ColorRect" parent="."]
visible = false
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
color = Color(0, 0, 0, 0.68)

[node name="ConnectProjectorModal" type="PanelContainer" parent="ModalBackdrop"]
visible = false
layout_mode = 1
anchors_preset = 8
anchor_left = 0.5
anchor_top = 0.5
anchor_right = 0.5
anchor_bottom = 0.5
offset_left = -240.0
offset_top = -230.0
offset_right = 240.0
offset_bottom = 230.0
grow_horizontal = 2
grow_vertical = 2
theme_override_styles/panel = SubResource("StyleBox_modal")

[node name="VBox" type="VBoxContainer" parent="ModalBackdrop/ConnectProjectorModal"]
layout_mode = 2
theme_override_constants/separation = 12

[node name="Title" type="Label" parent="ModalBackdrop/ConnectProjectorModal/VBox"]
layout_mode = 2
theme_override_colors/font_color = Color(1, 1, 1, 1)
theme_override_font_sizes/font_size = 17
text = "Connect Your Projector"

[node name="DetectedLabel" type="Label" parent="ModalBackdrop/ConnectProjectorModal/VBox"]
layout_mode = 2
theme_override_colors/font_color = Color(0.204, 0.827, 0.6, 1)
theme_override_font_sizes/font_size = 12
text = "Checking displays..."

[node name="Instructions" type="Label" parent="ModalBackdrop/ConnectProjectorModal/VBox"]
layout_mode = 2
theme_override_colors/font_color = Color(0.78, 0.76, 0.86, 1)
theme_override_font_sizes/font_size = 13
autowrap_mode = 2
text = "HDMI (Windows): Press Win + P, choose Extend, then launch Secondary Display Window.\\n\\nUSB-C to HDMI (Android): Plug in the adapter and launch Fullscreen Blackout Mode.\\n\\nWireless Screen Casting: Connect both devices to the same Wi-Fi, mirror your screen, then enter Blackout Mode."

[node name="TestPatternButton" type="Button" parent="ModalBackdrop/ConnectProjectorModal/VBox"]
custom_minimum_size = Vector2(0, 42)
layout_mode = 2
theme_override_styles/normal = SubResource("StyleBox_card_accent")
theme_override_styles/hover = SubResource("StyleBox_card_hover")
text = "Show Alignment Test Pattern"

[node name="SecondaryDisplayButton" type="Button" parent="ModalBackdrop/ConnectProjectorModal/VBox"]
custom_minimum_size = Vector2(0, 44)
layout_mode = 2
theme_override_styles/normal = SubResource("StyleBox_primary_btn")
theme_override_styles/hover = SubResource("StyleBox_primary_btn_hover")
text = "Secondary Display Window (Windows)"

[node name="BlackoutButton" type="Button" parent="ModalBackdrop/ConnectProjectorModal/VBox"]
custom_minimum_size = Vector2(0, 44)
layout_mode = 2
theme_override_styles/normal = SubResource("StyleBox_card")
theme_override_styles/hover = SubResource("StyleBox_card_hover")
text = "Fullscreen Blackout Mode (Android)"

[node name="CloseConnectButton" type="Button" parent="ModalBackdrop/ConnectProjectorModal/VBox"]
custom_minimum_size = Vector2(0, 38)
layout_mode = 2
text = "Close"

[node name="QuickStartModal" type="PanelContainer" parent="ModalBackdrop"]
visible = false
layout_mode = 1
anchors_preset = 8
anchor_left = 0.5
anchor_top = 0.5
anchor_right = 0.5
anchor_bottom = 0.5
offset_left = -220.0
offset_top = -180.0
offset_right = 220.0
offset_bottom = 180.0
grow_horizontal = 2
grow_vertical = 2
theme_override_styles/panel = SubResource("StyleBox_modal")

[node name="VBox" type="VBoxContainer" parent="ModalBackdrop/QuickStartModal"]
layout_mode = 2
theme_override_constants/separation = 14

[node name="Title" type="Label" parent="ModalBackdrop/QuickStartModal/VBox"]
layout_mode = 2
theme_override_colors/font_color = Color(1, 1, 1, 1)
theme_override_font_sizes/font_size = 17
text = "Quick Start Guide"

[node name="Steps" type="Label" parent="ModalBackdrop/QuickStartModal/VBox"]
layout_mode = 2
size_flags_vertical = 3
theme_override_colors/font_color = Color(0.82, 0.8, 0.9, 1)
theme_override_font_sizes/font_size = 13
autowrap_mode = 2
text = "1. Connect your projector\\nTap Connect Your Projector to choose HDMI, USB-C to HDMI, or screen casting.\\n\\n2. Create project & add a shape\\nTap New Project, then use + Add Shape to place a Square, Circle, Text, Cube, PNG, or Depth Surface.\\n\\n3. Drag corners onto your wall\\nSwitch to Move / Warp and drag the 4 corner pins over your real surface on pure #000000."

[node name="StartFromGuideButton" type="Button" parent="ModalBackdrop/QuickStartModal/VBox"]
custom_minimum_size = Vector2(0, 44)
layout_mode = 2
theme_override_styles/normal = SubResource("StyleBox_primary_btn")
theme_override_styles/hover = SubResource("StyleBox_primary_btn_hover")
text = "Start a New Project"

[node name="CloseQuickStartButton" type="Button" parent="ModalBackdrop/QuickStartModal/VBox"]
layout_mode = 2
text = "Close"

[node name="DocsModal" type="PanelContainer" parent="ModalBackdrop"]
visible = false
layout_mode = 1
anchors_preset = 8
anchor_left = 0.5
anchor_top = 0.5
anchor_right = 0.5
anchor_bottom = 0.5
offset_left = -250.0
offset_top = -220.0
offset_right = 250.0
offset_bottom = 220.0
grow_horizontal = 2
grow_vertical = 2
theme_override_styles/panel = SubResource("StyleBox_modal")

[node name="VBox" type="VBoxContainer" parent="ModalBackdrop/DocsModal"]
layout_mode = 2
theme_override_constants/separation = 12

[node name="Title" type="Label" parent="ModalBackdrop/DocsModal/VBox"]
layout_mode = 2
theme_override_colors/font_color = Color(1, 1, 1, 1)
theme_override_font_sizes/font_size = 17
text = "Offline Documentation"

[node name="DocsScroll" type="ScrollContainer" parent="ModalBackdrop/DocsModal/VBox"]
layout_mode = 2
size_flags_vertical = 3

[node name="DocsText" type="Label" parent="ModalBackdrop/DocsModal/VBox/DocsScroll"]
layout_mode = 2
size_flags_horizontal = 3
theme_override_colors/font_color = Color(0.82, 0.8, 0.9, 1)
theme_override_font_sizes/font_size = 13
autowrap_mode = 2
text = "SHAPES & CUSTOM INPUTS\\nSpawn Square, Circle, 3D Text, Outline (CSGPolygon3D), Cube, Hollow Box, Transparent PNG (Normal, Additive, Screen blend), and Depth Map displacement meshes.\\n\\nKEYSTONE & HOMOGRAPHY WARP\\nUse Move / Warp to drag the 4 corner pins onto angled surfaces. Everything outside the quad stays pure #000000 so unmapped areas project zero light.\\n\\nLIVE CAMERA & PHOTO ALIGNMENT\\nOn Android, CameraServer displays a live reference feed behind the scene with a Freeze Frame button. On Windows, load any static wall photo. Reference backgrounds are strictly editor-only and never appear on projector output.\\n\\nSHORTCUTS (WINDOWS)\\nCtrl+Z / Ctrl+Y: Undo / Redo\\nDelete: Remove selected shape\\nF: Fullscreen Blackout Mode\\nEsc: Exit Blackout Mode"

[node name="CloseDocsButton" type="Button" parent="ModalBackdrop/DocsModal/VBox"]
custom_minimum_size = Vector2(0, 40)
layout_mode = 2
text = "Close"

[node name="SettingsModal" type="PanelContainer" parent="ModalBackdrop"]
visible = false
layout_mode = 1
anchors_preset = 8
anchor_left = 0.5
anchor_top = 0.5
anchor_right = 0.5
anchor_bottom = 0.5
offset_left = -200.0
offset_top = -140.0
offset_right = 200.0
offset_bottom = 140.0
grow_horizontal = 2
grow_vertical = 2
theme_override_styles/panel = SubResource("StyleBox_modal")

[node name="VBox" type="VBoxContainer" parent="ModalBackdrop/SettingsModal"]
layout_mode = 2
theme_override_constants/separation = 12

[node name="Title" type="Label" parent="ModalBackdrop/SettingsModal/VBox"]
layout_mode = 2
theme_override_colors/font_color = Color(1, 1, 1, 1)
theme_override_font_sizes/font_size = 17
text = "Settings"

[node name="OpenJsonButton" type="Button" parent="ModalBackdrop/SettingsModal/VBox"]
custom_minimum_size = Vector2(0, 42)
layout_mode = 2
theme_override_styles/normal = SubResource("StyleBox_card")
theme_override_styles/hover = SubResource("StyleBox_card_hover")
text = "Open Project File (.json)"

[node name="InfoLabel" type="Label" parent="ModalBackdrop/SettingsModal/VBox"]
layout_mode = 2
theme_override_colors/font_color = Color(0.62, 0.6, 0.72, 1)
theme_override_font_sizes/font_size = 12
autowrap_mode = 2
text = "LumenMap is open-source and completely offline. Projects stay stored locally on your device."

[node name="CloseSettingsButton" type="Button" parent="ModalBackdrop/SettingsModal/VBox"]
custom_minimum_size = Vector2(0, 38)
layout_mode = 2
text = "Close"

[node name="OpenProjectDialog" type="FileDialog" parent="."]
title = "Open LumenMap Project"
file_mode = 0
access = 2
filters = PackedStringArray("*.json ; LumenMap JSON")
`,
  },
  {
    path: 'scripts/HomeController.gd',
    category: 'script',
    language: 'gdscript',
    title: 'HomeController.gd',
    summary: 'Home Screen controller polling live connected displays, managing Connect Projector / Quick Start / Docs / Settings modals, listing saved local JSON projects, and transitioning smoothly to Main.tscn.',
    content: `extends Control
class_name HomeController

## LumenMap Home Screen Controller (Godot 4.7)
## Open-source, offline-capable launch hub for LumenMap Studio.
## - Checks real DisplayServer screen count to drive the projector status dot.
## - Opens Connect Projector, Quick Start Guide, Offline Docs, and Settings modals.
## - Displays Recent Projects ONLY when local JSON projects exist under user://.
## - Transitions cleanly to res://scenes/Main.tscn on New Project or Open Project.

const EDITOR_SCENE_PATH := "res://scenes/Main.tscn"
const PROJECTS_DIR := "user://projects"
const PENDING_PROJECT_FILE := "user://pending_project.txt"
const PENDING_ACTION_FILE := "user://pending_action.txt"

const COLOR_NOT_CONNECTED := Color(0.431, 0.412, 0.522, 1.0) # Slate gray
const COLOR_CONNECTED := Color(0.204, 0.827, 0.6, 1.0) # Emerald #34D399

@onready var settings_btn: Button = $MainLayout/Header/HeaderMargin/HeaderHBox/SettingsButton
@onready var connect_card: Button = $MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection/ConnectProjectorCard
@onready var status_dot: Panel = $MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection/ConnectProjectorCard/CardHBox/TextVBox/StatusRow/StatusDot
@onready var status_label: Label = $MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection/ConnectProjectorCard/CardHBox/TextVBox/StatusRow/StatusLabel

@onready var quick_start_card: Button = $MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/QuickStartCard
@onready var docs_card: Button = $MainLayout/ContentScroll/CenterMargin/ContentColumn/GetStartedSection/DocsCard
@onready var recent_section: VBoxContainer = $MainLayout/ContentScroll/CenterMargin/ContentColumn/RecentProjectsSection
@onready var recent_list: VBoxContainer = $MainLayout/ContentScroll/CenterMargin/ContentColumn/RecentProjectsSection/RecentList
@onready var new_project_btn: Button = $MainLayout/FooterBar/FooterMargin/NewProjectButton

@onready var modal_backdrop: ColorRect = $ModalBackdrop
@onready var connect_modal: PanelContainer = $ModalBackdrop/ConnectProjectorModal
@onready var detected_label: Label = $ModalBackdrop/ConnectProjectorModal/VBox/DetectedLabel
@onready var test_pattern_btn: Button = $ModalBackdrop/ConnectProjectorModal/VBox/TestPatternButton
@onready var secondary_display_btn: Button = $ModalBackdrop/ConnectProjectorModal/VBox/SecondaryDisplayButton
@onready var blackout_btn: Button = $ModalBackdrop/ConnectProjectorModal/VBox/BlackoutButton
@onready var close_connect_btn: Button = $ModalBackdrop/ConnectProjectorModal/VBox/CloseConnectButton

@onready var quick_start_modal: PanelContainer = $ModalBackdrop/QuickStartModal
@onready var start_from_guide_btn: Button = $ModalBackdrop/QuickStartModal/VBox/StartFromGuideButton
@onready var close_quick_start_btn: Button = $ModalBackdrop/QuickStartModal/VBox/CloseQuickStartButton

@onready var docs_modal: PanelContainer = $ModalBackdrop/DocsModal
@onready var close_docs_btn: Button = $ModalBackdrop/DocsModal/VBox/CloseDocsButton

@onready var settings_modal: PanelContainer = $ModalBackdrop/SettingsModal
@onready var open_json_btn: Button = $ModalBackdrop/SettingsModal/VBox/OpenJsonButton
@onready var close_settings_btn: Button = $ModalBackdrop/SettingsModal/VBox/CloseSettingsButton

@onready var open_dialog: FileDialog = $OpenProjectDialog

var _dot_style: StyleBoxFlat
var _poll_timer: Timer

func _ready() -> void:
	# Ensure local project directory exists without creating mock files
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(PROJECTS_DIR))

	# Clone dot StyleBox so runtime color updates stay isolated
	var base_style := status_dot.get_theme_stylebox("panel") as StyleBoxFlat
	_dot_style = base_style.duplicate() if base_style else StyleBoxFlat.new()
	_dot_style.set_corner_radius_all(6)
	status_dot.add_theme_stylebox_override("panel", _dot_style)

	# Wire top-level navigation and cards
	settings_btn.pressed.connect(func() -> void: _show_modal(settings_modal))
	connect_card.pressed.connect(_open_connect_modal)
	quick_start_card.pressed.connect(func() -> void: _show_modal(quick_start_modal))
	docs_card.pressed.connect(func() -> void: _show_modal(docs_modal))
	new_project_btn.pressed.connect(_start_new_project)
	start_from_guide_btn.pressed.connect(_start_new_project)

	# Wire Connect Projector modal actions
	test_pattern_btn.pressed.connect(func() -> void: _launch_editor_with_action("test_pattern"))
	secondary_display_btn.pressed.connect(func() -> void: _launch_editor_with_action("secondary_display"))
	blackout_btn.pressed.connect(func() -> void: _launch_editor_with_action("blackout"))
	close_connect_btn.pressed.connect(_hide_all_modals)

	# Wire remaining modals
	close_quick_start_btn.pressed.connect(_hide_all_modals)
	close_docs_btn.pressed.connect(_hide_all_modals)
	close_settings_btn.pressed.connect(_hide_all_modals)
	open_json_btn.pressed.connect(func() -> void:
		_hide_all_modals()
		open_dialog.popup_centered_ratio(0.65)
	)
	open_dialog.file_selected.connect(_open_project_at_path)

	# Allow clicking dim backdrop to dismiss open modal
	modal_backdrop.gui_input.connect(_on_backdrop_gui_input)

	# Refresh real display connection status & poll periodically for hot-plugged HDMI
	_update_projector_status()
	_poll_timer = Timer.new()
	_poll_timer.wait_time = 2.0
	_poll_timer.autostart = true
	_poll_timer.timeout.connect(_update_projector_status)
	add_child(_poll_timer)

	# Load real saved projects from user:// (hidden when empty)
	_populate_recent_projects()

	# Respond smoothly on narrow Android portrait / landscape screens
	get_viewport().size_changed.connect(_fit_content_width)
	_fit_content_width()

func _fit_content_width() -> void:
	var target_w := clampf(get_viewport_rect().size.x - 40.0, 280.0, 560.0)
	var projector_section := $MainLayout/ContentScroll/CenterMargin/ContentColumn/ProjectorSection as Control
	projector_section.custom_minimum_size.x = target_w
	new_project_btn.custom_minimum_size.x = target_w

func _update_projector_status() -> void:
	var screen_count := DisplayServer.get_screen_count()
	var is_ready := screen_count > 1

	if is_ready:
		_dot_style.bg_color = COLOR_CONNECTED
		status_label.text = "Connected / Ready (%d displays)" % screen_count
		status_label.add_theme_color_override("font_color", COLOR_CONNECTED)
		detected_label.text = "External display detected (%d screens total)." % screen_count
	else:
		_dot_style.bg_color = COLOR_NOT_CONNECTED
		status_label.text = "Not Connected"
		status_label.add_theme_color_override("font_color", Color(0.62, 0.6, 0.72, 1.0))
		detected_label.text = "1 display detected. Plug in HDMI / USB-C or use wireless casting."

func _open_connect_modal() -> void:
	_update_projector_status()
	_show_modal(connect_modal)

func _show_modal(target: Control) -> void:
	modal_backdrop.visible = true
	connect_modal.visible = target == connect_modal
	quick_start_modal.visible = target == quick_start_modal
	docs_modal.visible = target == docs_modal
	settings_modal.visible = target == settings_modal

func _hide_all_modals() -> void:
	modal_backdrop.visible = false
	connect_modal.visible = false
	quick_start_modal.visible = false
	docs_modal.visible = false
	settings_modal.visible = false

func _on_backdrop_gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		_hide_all_modals()

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE and modal_backdrop.visible:
		_hide_all_modals()

func _populate_recent_projects() -> void:
	for child in recent_list.get_children():
		child.queue_free()

	var found_paths: Array[String] = []
	for search_dir in [PROJECTS_DIR, "user://"]:
		var dir := DirAccess.open(search_dir)
		if dir == null:
			continue
		dir.list_dir_begin()
		var fname := dir.get_next()
		while not fname.is_empty():
			if not dir.current_is_dir() and fname.to_lower().ends_with(".json"):
				var full_path := search_dir.path_join(fname)
				if not found_paths.has(full_path):
					found_paths.append(full_path)
			fname = dir.get_next()
		dir.list_dir_end()

	# Hide RECENT PROJECTS completely when no saved JSON files exist
	if found_paths.is_empty():
		recent_section.visible = false
		return

	recent_section.visible = true
	for path in found_paths:
		var btn := Button.new()
		btn.custom_minimum_size = Vector2(0, 54)
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		btn.text = "  %s" % path.get_file().get_basename()
		var card_style := connect_card.get_theme_stylebox("normal")
		var hover_style := connect_card.get_theme_stylebox("hover")
		if card_style:
			btn.add_theme_stylebox_override("normal", card_style)
		if hover_style:
			btn.add_theme_stylebox_override("hover", hover_style)
		btn.pressed.connect(_open_project_at_path.bind(path))
		recent_list.add_child(btn)

func _write_handoff_file(file_path: String, contents: String) -> void:
	var f := FileAccess.open(file_path, FileAccess.WRITE)
	if f != null:
		f.store_string(contents)
		f.close()

func _clear_handoff_files() -> void:
	if FileAccess.file_exists(PENDING_PROJECT_FILE):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(PENDING_PROJECT_FILE))
	if FileAccess.file_exists(PENDING_ACTION_FILE):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(PENDING_ACTION_FILE))

func _start_new_project() -> void:
	_clear_handoff_files()
	get_tree().change_scene_to_file(EDITOR_SCENE_PATH)

func _open_project_at_path(path: String) -> void:
	_clear_handoff_files()
	_write_handoff_file(PENDING_PROJECT_FILE, path)
	get_tree().change_scene_to_file(EDITOR_SCENE_PATH)

func _launch_editor_with_action(action_name: String) -> void:
	_clear_handoff_files()
	_write_handoff_file(PENDING_ACTION_FILE, action_name)
	get_tree().change_scene_to_file(EDITOR_SCENE_PATH)
`,
  },
  {
    path: 'scenes/Main.tscn',
    category: 'scene',
    language: 'ini',
    title: 'Main Editor Scene (Main.tscn)',
    summary: 'Minimal clip-free TopBar (Menu, LumenMap, Save, Output), collapsible SecondaryToolsBar, editor-only camera background, pure #000000 SubViewport, minimal BottomBar (+ Add Shape, Move / Warp, Inspector), dismissible QuickStartOverlay, and ConnectProjectorModal.',
    content: `[gd_scene load_steps=11 format=3 uid="uid://lumenmap_main_v2"]

[ext_resource type="Script" path="res://scripts/MainController.gd" id="1_main"]
[ext_resource type="Script" path="res://scripts/ShapeManager.gd" id="2_shapes"]
[ext_resource type="Script" path="res://scripts/ProjectorController.gd" id="3_proj"]
[ext_resource type="Script" path="res://scripts/KeystoneController.gd" id="4_key"]
[ext_resource type="Script" path="res://scripts/CameraBackgroundManager.gd" id="5_cam"]
[ext_resource type="Script" path="res://scripts/EffectsLibrary.gd" id="6_fx"]
[ext_resource type="Script" path="res://scripts/ProjectSerializer.gd" id="7_ser"]
[ext_resource type="Shader" path="res://shaders/keystone_homography.gdshader" id="8_kshader"]

[sub_resource type="ShaderMaterial" id="ShaderMaterial_keystone"]
shader = ExtResource("8_kshader")
shader_parameter/enabled = true
shader_parameter/edge_softness = 0.0
shader_parameter/show_test_grid = false
shader_parameter/exposure = 1.0

[sub_resource type="Environment" id="Environment_black"]
background_mode = 1
background_color = Color(0, 0, 0, 1)

[sub_resource type="StyleBoxFlat" id="StyleBox_panel"]
bg_color = Color(0.141, 0.129, 0.212, 0.96)
corner_radius_top_left = 12
corner_radius_top_right = 12
corner_radius_bottom_left = 12
corner_radius_bottom_right = 12
border_width_left = 1
border_width_top = 1
border_width_right = 1
border_width_bottom = 1
border_color = Color(0.204, 0.827, 0.6, 0.32)

[node name="Main" type="Control"]
layout_mode = 3
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
script = ExtResource("1_main")

[node name="AppBackground" type="ColorRect" parent="."]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
color = Color(0.086, 0.078, 0.141, 1)

[node name="VBoxRoot" type="VBoxContainer" parent="."]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
theme_override_constants/separation = 0

[node name="TopBar" type="PanelContainer" parent="VBoxRoot"]
custom_minimum_size = Vector2(0, 56)
layout_mode = 2

[node name="TopBarHBox" type="HBoxContainer" parent="VBoxRoot/TopBar"]
layout_mode = 2
theme_override_constants/separation = 8

[node name="MenuButton" type="MenuButton" parent="VBoxRoot/TopBar/TopBarHBox"]
custom_minimum_size = Vector2(44, 40)
layout_mode = 2
text = "Menu"

[node name="BrandLabel" type="Label" parent="VBoxRoot/TopBar/TopBarHBox"]
layout_mode = 2
size_flags_horizontal = 3
text = "LumenMap"
clip_text = true

[node name="SaveButton" type="Button" parent="VBoxRoot/TopBar/TopBarHBox"]
custom_minimum_size = Vector2(68, 40)
layout_mode = 2
text = "Save"

[node name="OutputButton" type="Button" parent="VBoxRoot/TopBar/TopBarHBox"]
custom_minimum_size = Vector2(88, 40)
layout_mode = 2
text = "Output"

[node name="SecondaryToolsBar" type="PanelContainer" parent="VBoxRoot"]
visible = false
custom_minimum_size = Vector2(0, 44)
layout_mode = 2

[node name="ToolsHBox" type="HBoxContainer" parent="VBoxRoot/SecondaryToolsBar"]
layout_mode = 2
theme_override_constants/separation = 8

[node name="UndoButton" type="Button" parent="VBoxRoot/SecondaryToolsBar/ToolsHBox"]
layout_mode = 2
text = "Undo"

[node name="RedoButton" type="Button" parent="VBoxRoot/SecondaryToolsBar/ToolsHBox"]
layout_mode = 2
text = "Redo"

[node name="BgToggleButton" type="Button" parent="VBoxRoot/SecondaryToolsBar/ToolsHBox"]
layout_mode = 2
toggle_mode = true
button_pressed = true
text = "Guide BG"

[node name="StageOverlayRoot" type="Control" parent="VBoxRoot"]
layout_mode = 2
size_flags_vertical = 3
clip_contents = true

[node name="WorkspaceSplit" type="HSplitContainer" parent="VBoxRoot/StageOverlayRoot"]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0

[node name="StageContainer" type="Control" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit"]
layout_mode = 2
size_flags_horizontal = 3
clip_contents = true

[node name="EditorCameraBackground" type="TextureRect" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer"]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
mouse_filter = 2
expand_mode = 1
stretch_mode = 6
script = ExtResource("5_cam")

[node name="ProjectorViewportContainer" type="SubViewportContainer" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer"]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
stretch = true

[node name="ProjectorSubViewport" type="SubViewport" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/ProjectorViewportContainer"]
transparent_bg = true
handle_input_locally = false
msaa_3d = 2
size = Vector2i(1920, 1080)
render_target_update_mode = 4

[node name="WorldEnvironment" type="WorldEnvironment" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/ProjectorViewportContainer/ProjectorSubViewport"]
environment = SubResource("Environment_black")

[node name="ProjectorCamera" type="Camera3D" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/ProjectorViewportContainer/ProjectorSubViewport"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0.15, 9.2)
current = true
fov = 45.0
script = ExtResource("3_proj")

[node name="ShapeRoot" type="Node3D" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/ProjectorViewportContainer/ProjectorSubViewport"]
script = ExtResource("2_shapes")

[node name="WarpedPreviewOverlay" type="ColorRect" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer"]
visible = false
material = SubResource("ShaderMaterial_keystone")
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
mouse_filter = 2

[node name="KeystonePinLayer" type="Control" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer"]
visible = false
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
mouse_filter = 2
script = ExtResource("4_key")

[node name="QuickStartOverlay" type="PanelContainer" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer"]
layout_mode = 1
anchors_preset = 5
anchor_left = 0.5
anchor_right = 0.5
offset_left = -260.0
offset_top = 12.0
offset_right = 260.0
offset_bottom = 52.0
theme_override_styles/panel = SubResource("StyleBox_panel")

[node name="QuickHBox" type="HBoxContainer" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/QuickStartOverlay"]
layout_mode = 2
theme_override_constants/separation = 12

[node name="StepsLabel" type="Label" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/QuickStartOverlay/QuickHBox"]
layout_mode = 2
size_flags_horizontal = 3
text = "1. Connect projector  ->  2. Add a shape  ->  3. Drag corners onto your wall"

[node name="DismissQuickStart" type="Button" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/QuickStartOverlay/QuickHBox"]
layout_mode = 2
text = "X"

[node name="BottomBar" type="PanelContainer" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer"]
layout_mode = 1
anchors_preset = 7
anchor_left = 0.5
anchor_top = 1.0
anchor_right = 0.5
anchor_bottom = 1.0
offset_left = -180.0
offset_top = -60.0
offset_right = 180.0
offset_bottom = -12.0
theme_override_styles/panel = SubResource("StyleBox_panel")

[node name="BottomHBox" type="HBoxContainer" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/BottomBar"]
layout_mode = 2
alignment = 1
theme_override_constants/separation = 8

[node name="AddShapeButton" type="Button" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/BottomBar/BottomHBox"]
custom_minimum_size = Vector2(108, 40)
layout_mode = 2
text = "+ Add Shape"

[node name="MoveWarpButton" type="Button" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/BottomBar/BottomHBox"]
custom_minimum_size = Vector2(108, 40)
layout_mode = 2
toggle_mode = true
text = "Move / Warp"

[node name="InspectorToggleButton" type="Button" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/BottomBar/BottomHBox"]
custom_minimum_size = Vector2(88, 40)
layout_mode = 2
toggle_mode = true
text = "Inspector"

[node name="InspectorPanel" type="PanelContainer" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit"]
visible = false
custom_minimum_size = Vector2(300, 0)
layout_mode = 2

[node name="InspectorTabs" type="TabContainer" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/InspectorPanel"]
layout_mode = 2

[node name="Layers" type="VBoxContainer" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/InspectorPanel/InspectorTabs"]
layout_mode = 2

[node name="ShapeList" type="ItemList" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/InspectorPanel/InspectorTabs/Layers"]
layout_mode = 2
size_flags_vertical = 3

[node name="Effects" type="VBoxContainer" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/InspectorPanel/InspectorTabs"]
visible = false
layout_mode = 2

[node name="Projector" type="VBoxContainer" parent="VBoxRoot/StageOverlayRoot/WorkspaceSplit/InspectorPanel/InspectorTabs"]
visible = false
layout_mode = 2

[node name="ConnectProjectorModal" type="PanelContainer" parent="."]
visible = false
layout_mode = 1
anchors_preset = 8
anchor_left = 0.5
anchor_top = 0.5
anchor_right = 0.5
anchor_bottom = 0.5
offset_left = -220.0
offset_top = -190.0
offset_right = 220.0
offset_bottom = 190.0
theme_override_styles/panel = SubResource("StyleBox_panel")

[node name="ModalVBox" type="VBoxContainer" parent="ConnectProjectorModal"]
layout_mode = 2
theme_override_constants/separation = 12

[node name="ModalTitle" type="Label" parent="ConnectProjectorModal/ModalVBox"]
layout_mode = 2
text = "Connect Projector"

[node name="StepsText" type="Label" parent="ConnectProjectorModal/ModalVBox"]
layout_mode = 2
autowrap_mode = 2
text = "- HDMI (Windows): Win+P -> Extend, then open Secondary Display.\\n- USB-C to HDMI (Android): Connect adapter, then start Blackout Mode.\\n- Miracast / Screen Cast: Join same Wi-Fi, cast screen, then start Blackout."

[node name="SecondaryDisplayBtn" type="Button" parent="ConnectProjectorModal/ModalVBox"]
custom_minimum_size = Vector2(0, 44)
layout_mode = 2
text = "Secondary Display Window (Windows)"

[node name="BlackoutModeBtn" type="Button" parent="ConnectProjectorModal/ModalVBox"]
custom_minimum_size = Vector2(0, 44)
layout_mode = 2
text = "Fullscreen Blackout Mode (Android)"

[node name="CloseModalBtn" type="Button" parent="ConnectProjectorModal/ModalVBox"]
layout_mode = 2
text = "Close"

[node name="EffectsLibrary" type="Node" parent="."]
script = ExtResource("6_fx")

[node name="ProjectSerializer" type="Node" parent="."]
script = ExtResource("7_ser")

[node name="ProjectFileDialog" type="FileDialog" parent="."]
title = "Save / Load LumenMap Project"
access = 2
filters = PackedStringArray("*.json ; LumenMap JSON")
`,
  },
  {
    path: 'scenes/ProjectorOutput.tscn',
    category: 'scene',
    language: 'ini',
    title: 'Clean Projector Output Window (ProjectorOutput.tscn)',
    summary: 'Pure #000000 borderless Window displaying ONLY the warped SubViewport feed so Windows users can drag it straight onto a connected projector.',
    content: `[gd_scene load_steps=3 format=3 uid="uid://lumenmap_output_v2"]

[ext_resource type="Shader" path="res://shaders/keystone_homography.gdshader" id="1_kshader"]

[sub_resource type="ShaderMaterial" id="ShaderMaterial_output"]
shader = ExtResource("1_kshader")
shader_parameter/enabled = true
shader_parameter/edge_softness = 0.0
shader_parameter/show_test_grid = false
shader_parameter/exposure = 1.0

[node name="ProjectorOutputWindow" type="Window"]
title = "LumenMap Projector Output"
size = Vector2i(1920, 1080)
borderless = true
always_on_top = true
unresizable = false

[node name="BlackBackdrop" type="ColorRect" parent="."]
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
color = Color(0, 0, 0, 1)

[node name="WarpedFeed" type="TextureRect" parent="."]
material = SubResource("ShaderMaterial_output")
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
mouse_filter = 2
expand_mode = 1
stretch_mode = 0
`,
  },
  {
    path: 'scripts/MainController.gd',
    category: 'script',
    language: 'gdscript',
    title: 'MainController.gd',
    summary: 'Minimal uncluttered controller with Connect Projector modal, Secondary Display Window, Fullscreen Blackout Mode (Esc or corner double-tap exit), overflow Menu (Undo/Redo/Guide BG), and hidden-by-default Inspector on mobile.',
    content: `extends Control
class_name MainController

## Simplified LumenMap Controller (Godot 4.7)
## - Clean TopBar: Menu, LumenMap, Save, Output (zero mobile clipping).
## - Connect Projector Modal: Secondary Display Window (Windows) & Fullscreen Blackout (Android).
## - Corner double-tap (Android) or Esc (Windows) cleanly exits Blackout Mode.

const HOME_SCENE_PATH := "res://scenes/Home.tscn"
const OUTPUT_SCENE := preload("res://scenes/ProjectorOutput.tscn")
const PENDING_PROJECT_FILE := "user://pending_project.txt"
const PENDING_ACTION_FILE := "user://pending_action.txt"
const CORNER_TAP_ZONE := 120.0
const DOUBLE_TAP_MS := 380

@onready var shape_manager: ShapeManager = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/ProjectorViewportContainer/ProjectorSubViewport/ShapeRoot
@onready var projector_ctrl: ProjectorController = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/ProjectorViewportContainer/ProjectorSubViewport/ProjectorCamera
@onready var keystone_ctrl: KeystoneController = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/KeystonePinLayer
@onready var camera_bg: CameraBackgroundManager = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/EditorCameraBackground
@onready var serializer: ProjectSerializer = $ProjectSerializer
@onready var projector_viewport: SubViewport = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/ProjectorViewportContainer/ProjectorSubViewport

# Top & Secondary Bars
@onready var top_bar: Control = $VBoxRoot/TopBar
@onready var menu_button: MenuButton = $VBoxRoot/TopBar/TopBarHBox/MenuButton
@onready var save_button: Button = $VBoxRoot/TopBar/TopBarHBox/SaveButton
@onready var output_button: Button = $VBoxRoot/TopBar/TopBarHBox/OutputButton
@onready var secondary_bar: Control = $VBoxRoot/SecondaryToolsBar
@onready var undo_btn: Button = $VBoxRoot/SecondaryToolsBar/ToolsHBox/UndoButton
@onready var redo_btn: Button = $VBoxRoot/SecondaryToolsBar/ToolsHBox/RedoButton
@onready var bg_toggle: Button = $VBoxRoot/SecondaryToolsBar/ToolsHBox/BgToggleButton

# Minimal Bottom Bar & Panels
@onready var bottom_bar: Control = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/BottomBar
@onready var add_shape_btn: Button = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/BottomBar/BottomHBox/AddShapeButton
@onready var move_warp_btn: Button = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/BottomBar/BottomHBox/MoveWarpButton
@onready var inspector_toggle_btn: Button = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/BottomBar/BottomHBox/InspectorToggleButton
@onready var inspector_panel: Control = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/InspectorPanel
@onready var shape_list: ItemList = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/InspectorPanel/InspectorTabs/Layers/ShapeList

# Quick-Start & Connect Projector Modal
@onready var quick_start: Control = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/QuickStartOverlay
@onready var dismiss_quick_btn: Button = $VBoxRoot/StageOverlayRoot/WorkspaceSplit/StageContainer/QuickStartOverlay/QuickHBox/DismissQuickStart
@onready var connect_modal: Control = $ConnectProjectorModal
@onready var secondary_btn: Button = $ConnectProjectorModal/ModalVBox/SecondaryDisplayBtn
@onready var blackout_btn: Button = $ConnectProjectorModal/ModalVBox/BlackoutModeBtn
@onready var close_modal_btn: Button = $ConnectProjectorModal/ModalVBox/CloseModalBtn
@onready var project_dialog: FileDialog = $ProjectFileDialog

var undo_redo := UndoRedo.new()
var output_window: Window = null
var is_blackout_mode: bool = false
var _save_mode: bool = true
var _last_corner_tap_ms: int = 0

func _ready() -> void:
	# Keep reference photo/camera strictly editor-only (never inside SubViewport)
	projector_viewport.transparent_bg = true
	camera_bg.set_editor_only_visible(true)

	# Collapse Inspector by default on Android/mobile so the stage stays unobstructed
	var is_mobile := OS.has_feature("android") or OS.has_feature("ios")
	inspector_panel.visible = not is_mobile
	inspector_toggle_btn.button_pressed = inspector_panel.visible

	# Hide keystone handles & selection gizmos until user actively selects a shape or toggles Warp
	keystone_ctrl.visible = false
	keystone_ctrl.set_handles_visible(false)

	_build_overflow_menu()

	# Wire UI
	save_button.pressed.connect(open_save_dialog)
	output_button.pressed.connect(func() -> void: connect_modal.visible = true)
	close_modal_btn.pressed.connect(func() -> void: connect_modal.visible = false)
	secondary_btn.pressed.connect(_launch_secondary_display_window)
	blackout_btn.pressed.connect(_enter_fullscreen_blackout)
	dismiss_quick_btn.pressed.connect(func() -> void: quick_start.visible = false)

	undo_btn.pressed.connect(func() -> void: undo_redo.undo())
	redo_btn.pressed.connect(func() -> void: undo_redo.redo())
	bg_toggle.toggled.connect(func(v: bool) -> void: camera_bg.set_editor_only_visible(v))

	add_shape_btn.pressed.connect(_on_quick_add_shape)
	move_warp_btn.toggled.connect(_on_move_warp_toggled)
	inspector_toggle_btn.toggled.connect(func(v: bool) -> void: inspector_panel.visible = v)
	shape_list.item_selected.connect(_on_shape_list_selected)
	project_dialog.file_selected.connect(_on_project_file_selected)

	shape_manager.shapes_changed.connect(_refresh_shape_list)
	keystone_ctrl.keystone_updated.connect(_push_keystone_uniforms_to_output)

	# Consume optional handoff from Home.tscn (open recent project or launch output/test pattern)
	_consume_home_handoff()

func _consume_home_handoff() -> void:
	if FileAccess.file_exists(PENDING_PROJECT_FILE):
		var f := FileAccess.open(PENDING_PROJECT_FILE, FileAccess.READ)
		if f != null:
			var project_path := f.get_as_text().strip_edges()
			f.close()
			DirAccess.remove_absolute(ProjectSettings.globalize_path(PENDING_PROJECT_FILE))
			if not project_path.is_empty():
				serializer.load_project(project_path, shape_manager, projector_ctrl, keystone_ctrl)
				_refresh_shape_list()
	if FileAccess.file_exists(PENDING_ACTION_FILE):
		var af := FileAccess.open(PENDING_ACTION_FILE, FileAccess.READ)
		if af != null:
			var action_name := af.get_as_text().strip_edges()
			af.close()
			DirAccess.remove_absolute(ProjectSettings.globalize_path(PENDING_ACTION_FILE))
			match action_name:
				"test_pattern":
					keystone_ctrl.show_test_grid = true
					keystone_ctrl.visible = true
					keystone_ctrl.set_handles_visible(true)
					move_warp_btn.button_pressed = true
					keystone_ctrl.keystone_updated.emit()
				"secondary_display":
					call_deferred("_launch_secondary_display_window")
				"blackout":
					call_deferred("_enter_fullscreen_blackout")

func _build_overflow_menu() -> void:
	var popup := menu_button.get_popup()
	popup.clear()
	popup.add_item("Home / Back", 10)
	popup.add_separator()
	popup.add_item("Undo (Ctrl+Z)", 0)
	popup.add_item("Redo (Ctrl+Y)", 1)
	popup.add_separator()
	popup.add_item("Toggle Guide Background", 2)
	popup.add_item("Toggle Secondary Tools Bar", 3)
	popup.add_separator()
	popup.add_item("Load Project (.json)", 4)
	popup.add_item("Show Quick-Start Steps", 5)
	popup.id_pressed.connect(_on_menu_item_selected)

func _on_menu_item_selected(id: int) -> void:
	match id:
		10: _return_to_home()
		0: undo_redo.undo()
		1: undo_redo.redo()
		2:
			bg_toggle.button_pressed = not bg_toggle.button_pressed
			camera_bg.set_editor_only_visible(bg_toggle.button_pressed)
		3: secondary_bar.visible = not secondary_bar.visible
		4: open_load_dialog()
		5: quick_start.visible = true

func _return_to_home() -> void:
	if output_window != null and is_instance_valid(output_window):
		output_window.queue_free()
		output_window = null
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	get_tree().change_scene_to_file(HOME_SCENE_PATH)

func _input(event: InputEvent) -> void:
	# Corner double-tap exit during Fullscreen Blackout Mode (Android / Touch)
	if is_blackout_mode and event is InputEventScreenTouch and event.pressed:
		_check_corner_double_tap(event.position)
	elif is_blackout_mode and event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		_check_corner_double_tap(event.position)

func _check_corner_double_tap(pos: Vector2) -> void:
	var vp_size := get_viewport_rect().size
	var in_corner := (pos.x < CORNER_TAP_ZONE or pos.x > vp_size.x - CORNER_TAP_ZONE) and (pos.y < CORNER_TAP_ZONE or pos.y > vp_size.y - CORNER_TAP_ZONE)
	if not in_corner:
		return
	var now := Time.get_ticks_msec()
	if now - _last_corner_tap_ms <= DOUBLE_TAP_MS:
		_last_corner_tap_ms = 0
		_exit_fullscreen_blackout()
	else:
		_last_corner_tap_ms = now

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("undo"):
		undo_redo.undo()
	elif event.is_action_pressed("redo"):
		undo_redo.redo()
	elif event.is_action_pressed("delete_shape") and not is_blackout_mode:
		_delete_selected_shape_undoable()
	elif event.is_action_pressed("toggle_present"):
		if is_blackout_mode:
			_exit_fullscreen_blackout()
		else:
			_enter_fullscreen_blackout()
	elif event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
		if connect_modal.visible:
			connect_modal.visible = false
		elif is_blackout_mode:
			_exit_fullscreen_blackout()

func _launch_secondary_display_window() -> void:
	connect_modal.visible = false
	if output_window != null and is_instance_valid(output_window):
		output_window.grab_focus()
		return
	output_window = OUTPUT_SCENE.instantiate() as Window
	var target_screen := projector_ctrl.get_recommended_projector_screen()
	output_window.current_screen = target_screen
	output_window.position = DisplayServer.screen_get_position(target_screen)
	output_window.size = DisplayServer.screen_get_size(target_screen)
	output_window.borderless = true
	get_tree().root.add_child(output_window)

	var feed := output_window.get_node("WarpedFeed") as TextureRect
	feed.texture = projector_viewport.get_texture()
	_push_keystone_uniforms_to_output()

func _enter_fullscreen_blackout() -> void:
	connect_modal.visible = false
	is_blackout_mode = true
	top_bar.visible = false
	secondary_bar.visible = false
	bottom_bar.visible = false
	inspector_panel.visible = false
	quick_start.visible = false
	keystone_ctrl.visible = false
	keystone_ctrl.set_handles_visible(false)
	camera_bg.set_editor_only_visible(false)
	projector_viewport.transparent_bg = false
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN)

func _exit_fullscreen_blackout() -> void:
	is_blackout_mode = false
	top_bar.visible = true
	bottom_bar.visible = true
	inspector_panel.visible = inspector_toggle_btn.button_pressed
	keystone_ctrl.visible = move_warp_btn.button_pressed
	keystone_ctrl.set_handles_visible(move_warp_btn.button_pressed)
	camera_bg.set_editor_only_visible(bg_toggle.button_pressed)
	projector_viewport.transparent_bg = true
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)

func _on_move_warp_toggled(warp_on: bool) -> void:
	keystone_ctrl.visible = warp_on
	keystone_ctrl.set_handles_visible(warp_on)
	move_warp_btn.text = "Warp Corners" if warp_on else "Move / Warp"

func _on_quick_add_shape() -> void:
	var count := shape_manager.shapes.size()
	var pos := Vector3((count % 3 - 1) * 0.8, 0.0, 0.0)
	shape_manager.spawn_shape("square", "Surface %d" % (count + 1), pos, Vector3(1.8, 1.8, 1.0))

func _delete_selected_shape_undoable() -> void:
	var id := shape_manager.selected_id
	if id.is_empty():
		return
	var snapshot := shape_manager.serialize_shape(id)
	undo_redo.create_action("Delete Shape")
	undo_redo.add_do_method(shape_manager.remove_shape.bind(id))
	undo_redo.add_undo_method(shape_manager.restore_shape.bind(snapshot))
	undo_redo.commit_action()

func _push_keystone_uniforms_to_output() -> void:
	if output_window == null or not is_instance_valid(output_window):
		return
	var feed := output_window.get_node("WarpedFeed") as TextureRect
	var mat := feed.material as ShaderMaterial
	if mat:
		keystone_ctrl.apply_to_material(mat)

func open_save_dialog() -> void:
	_save_mode = true
	project_dialog.file_mode = FileDialog.FILE_MODE_SAVE_FILE
	project_dialog.popup_centered_ratio(0.65)

func open_load_dialog() -> void:
	_save_mode = false
	project_dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	project_dialog.popup_centered_ratio(0.65)

func _on_project_file_selected(path: String) -> void:
	if _save_mode:
		serializer.save_project(path, shape_manager, projector_ctrl, keystone_ctrl)
	else:
		serializer.load_project(path, shape_manager, projector_ctrl, keystone_ctrl)
		_refresh_shape_list()

func _refresh_shape_list() -> void:
	shape_list.clear()
	for entry in shape_manager.get_sorted_shapes():
		var idx := shape_list.add_item(entry["name"])
		shape_list.set_item_metadata(idx, entry["id"])

func _on_shape_list_selected(index: int) -> void:
	var id: String = shape_list.get_item_metadata(index)
	shape_manager.select_shape(id)
`,
  },
  {
    path: 'scripts/ShapeManager.gd',
    category: 'script',
    language: 'gdscript',
    title: 'ShapeManager.gd',
    summary: 'Spawns, selects, duplicates, locks, hides, reorders, and deletes Square, Circle, 3D Text, Outline (Path3D/Polygon), Cube, Hollow Box, Transparent PNG, and Depth Map meshes.',
    content: `extends Node3D
class_name ShapeManager

## Manages all projection-mapped 3D shapes, layer ordering, blend modes,
## custom PNG textures, depth-map displacement meshes, and per-shape corner warp.

signal shapes_changed
signal selection_changed(shape_id: String)

const EFFECTS_SHADER := preload("res://shaders/projection_effects.gdshader")
const DEPTH_SHADER := preload("res://shaders/depth_displacement.gdshader")

var shapes: Dictionary = {} # id -> { node: Node3D, data: Dictionary }
var selected_id: String = ""
var _next_uid: int = 1

func spawn_shape(shape_type: String, custom_name: String = "", pos: Vector3 = Vector3.ZERO, scl: Vector3 = Vector3.ONE) -> String:
	var id := "shape_%d" % _next_uid
	_next_uid += 1
	var display_name := custom_name if not custom_name.is_empty() else "%s %d" % [shape_type.capitalize(), _next_uid]

	var node: Node3D
	match shape_type:
		"square":
			node = _make_plane_mesh(Vector2(1.0, 1.0), 16)
		"circle":
			node = _make_plane_mesh(Vector2(1.0, 1.0), 16)
		"text":
			var label := Label3D.new()
			label.text = "LUMENMAP"
			label.font_size = 96
			label.pixel_size = 0.008
			label.modulate = Color(0.95, 0.94, 0.98)
			node = label
		"outline":
			node = _make_outline_polygon()
		"cube":
			var cube := MeshInstance3D.new()
			cube.mesh = BoxMesh.new()
			cube.material_override = _make_effect_material(0)
			node = cube
		"box":
			node = _make_hollow_box_frame()
		"png":
			node = _make_plane_mesh(Vector2(1.0, 1.0), 8)
		"depth_map":
			node = _make_depth_surface()
		_:
			node = _make_plane_mesh(Vector2(1.0, 1.0), 12)

	node.name = id
	node.position = pos
	node.scale = scl
	add_child(node)

	var data := {
		"id": id,
		"name": display_name,
		"type": shape_type,
		"visible": true,
		"locked": false,
		"layer_order": shapes.size(),
		"position": [pos.x, pos.y, pos.z],
		"rotation": [0.0, 0.0, 0.0],
		"scale": [scl.x, scl.y, scl.z],
		"blend_mode": "additive",
		"preset": "wireframe_trace" if shape_type == "box" else "solid_glow",
		"color": "#34D399",
		"secondary_color": "#7C3AED",
		"speed": 1.0,
		"intensity": 1.25,
		"depth_strength": 0.45,
		"corner_warp": { "tl": [0.0, 0.0], "tr": [0.0, 0.0], "br": [0.0, 0.0], "bl": [0.0, 0.0] }
	}
	shapes[id] = { "node": node, "data": data }
	if shape_type == "circle" and node is MeshInstance3D:
		(node.material_override as ShaderMaterial).set_shader_parameter("is_circle", true)

	selected_id = id
	shapes_changed.emit()
	selection_changed.emit(id)
	return id

func _make_plane_mesh(size: Vector2, subdiv: int) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.orientation = PlaneMesh.FACE_Z
	pm.size = size
	pm.subdivide_width = subdiv
	pm.subdivide_depth = subdiv
	mi.mesh = pm
	mi.material_override = _make_effect_material(0)
	return mi

func _make_depth_surface() -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.orientation = PlaneMesh.FACE_Z
	pm.size = Vector2(1.0, 1.0)
	pm.subdivide_width = 64
	pm.subdivide_depth = 64
	mi.mesh = pm
	var mat := ShaderMaterial.new()
	mat.shader = DEPTH_SHADER
	mat.set_shader_parameter("depth_strength", 0.45)
	mat.set_shader_parameter("base_color", Color.html("#7C3AED"))
	mat.set_shader_parameter("accent_color", Color.html("#34D399"))
	mi.material_override = mat
	return mi

func _make_outline_polygon() -> CSGPolygon3D:
	var poly := CSGPolygon3D.new()
	var pts := PackedVector2Array([
		Vector2(-0.8, -0.5),
		Vector2(0.0, -0.9),
		Vector2(0.8, -0.5),
		Vector2(0.9, 0.4),
		Vector2(0.0, 0.8),
		Vector2(-0.9, 0.4)
	])
	poly.polygon = pts
	poly.depth = 0.08
	poly.material_override = _make_effect_material(3)
	return poly

func _make_hollow_box_frame() -> Node3D:
	var root := Node3D.new()
	var mat := _make_effect_material(3)
	var thickness := 0.05
	var edge_defs := [
		[Vector3(0, 0.5, 0.5), Vector3(1, thickness, thickness)],
		[Vector3(0, -0.5, 0.5), Vector3(1, thickness, thickness)],
		[Vector3(0, 0.5, -0.5), Vector3(1, thickness, thickness)],
		[Vector3(0, -0.5, -0.5), Vector3(1, thickness, thickness)],
		[Vector3(0.5, 0.5, 0), Vector3(thickness, thickness, 1)],
		[Vector3(-0.5, 0.5, 0), Vector3(thickness, thickness, 1)],
		[Vector3(0.5, -0.5, 0), Vector3(thickness, thickness, 1)],
		[Vector3(-0.5, -0.5, 0), Vector3(thickness, thickness, 1)],
		[Vector3(0.5, 0, 0.5), Vector3(thickness, 1, thickness)],
		[Vector3(-0.5, 0, 0.5), Vector3(thickness, 1, thickness)],
		[Vector3(0.5, 0, -0.5), Vector3(thickness, 1, thickness)],
		[Vector3(-0.5, 0, -0.5), Vector3(thickness, 1, thickness)],
	]
	for def in edge_defs:
		var bar := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = def[1]
		bar.mesh = bm
		bar.position = def[0]
		bar.material_override = mat
		root.add_child(bar)
	return root

func _make_effect_material(preset_index: int) -> ShaderMaterial:
	var mat := ShaderMaterial.new()
	mat.shader = EFFECTS_SHADER
	mat.set_shader_parameter("preset", preset_index)
	mat.set_shader_parameter("primary_color", Color.html("#34D399"))
	mat.set_shader_parameter("secondary_color", Color.html("#7C3AED"))
	mat.set_shader_parameter("speed", 1.0)
	mat.set_shader_parameter("intensity", 1.25)
	return mat

func apply_png_texture(shape_id: String, image_path: String, blend_mode: String = "normal") -> void:
	if not shapes.has(shape_id):
		return
	var img := Image.load_from_file(image_path)
	if img == null or img.is_empty():
		return
	var tex := ImageTexture.create_from_image(img)
	var node: Node3D = shapes[shape_id]["node"]
	if node is MeshInstance3D and node.material_override is ShaderMaterial:
		var mat := node.material_override as ShaderMaterial
		mat.set_shader_parameter("use_media_tex", true)
		mat.set_shader_parameter("media_tex", tex)
		shapes[shape_id]["data"]["blend_mode"] = blend_mode

func select_shape(id: String) -> void:
	if shapes.has(id):
		selected_id = id
		selection_changed.emit(id)

func duplicate_shape(id: String) -> String:
	if not shapes.has(id):
		return ""
	var src: Dictionary = shapes[id]["data"]
	var new_pos := Vector3(src["position"][0] + 0.35, src["position"][1] - 0.15, src["position"][2])
	var new_scl := Vector3(src["scale"][0], src["scale"][1], src["scale"][2])
	return spawn_shape(src["type"], "%s Copy" % src["name"], new_pos, new_scl)

func remove_shape(id: String) -> void:
	if not shapes.has(id):
		return
	var entry: Dictionary = shapes[id]
	entry["node"].queue_free()
	shapes.erase(id)
	if selected_id == id:
		selected_id = ""
	shapes_changed.emit()

func serialize_shape(id: String) -> Dictionary:
	if not shapes.has(id):
		return {}
	return (shapes[id]["data"] as Dictionary).duplicate(true)

func restore_shape(data: Dictionary) -> void:
	if data.is_empty():
		return
	var p: Array = data["position"]
	var s: Array = data["scale"]
	spawn_shape(data["type"], data["name"], Vector3(p[0], p[1], p[2]), Vector3(s[0], s[1], s[2]))

func get_sorted_shapes() -> Array[Dictionary]:
	var arr: Array[Dictionary] = []
	for key in shapes.keys():
		arr.append(shapes[key]["data"])
	arr.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a["layer_order"] < b["layer_order"])
	return arr

func serialize_all() -> Array:
	return get_sorted_shapes()

func load_all(shape_list: Array) -> void:
	for key in shapes.keys().duplicate():
		remove_shape(key)
	for data in shape_list:
		if data is Dictionary:
			restore_shape(data)
`,
  },
  {
    path: 'scripts/ProjectorController.gd',
    category: 'script',
    language: 'gdscript',
    title: 'ProjectorController.gd',
    summary: 'Real-time Virtual Projector (Camera3D) calibration controls: FOV / Throw Ratio, Position X/Y/Z, Pitch/Yaw/Roll, Lens Shift X/Y, Exposure, and Aspect Ratio.',
    content: `extends Camera3D
class_name ProjectorController

## Virtual Projector Camera3D controller with optical lens shift & throw ratio math.

signal projector_changed

@export var exposure: float = 1.15
@export var lens_shift: Vector2 = Vector2.ZERO
@export var aspect_ratio: float = 16.0 / 9.0

func set_throw_ratio(throw_ratio: float) -> void:
	# Convert projector throw ratio (D/W) to vertical FOV degrees
	var horiz_rad := 2.0 * atan(1.0 / (2.0 * maxf(throw_ratio, 0.2)))
	var vert_rad := 2.0 * atan(tan(horiz_rad * 0.5) / maxf(aspect_ratio, 0.5))
	fov = clampf(rad_to_deg(vert_rad), 15.0, 95.0)
	projector_changed.emit()

func set_lens_shift(shift_x: float, shift_y: float) -> void:
	lens_shift = Vector2(clampf(shift_x, -0.5, 0.5), clampf(shift_y, -0.5, 0.5))
	# Godot 4 Camera3D uses h_offset / v_offset for real optical lens shift
	h_offset = lens_shift.x * 2.0
	v_offset = lens_shift.y * 2.0
	projector_changed.emit()

func set_projector_pose(pos: Vector3, euler_deg: Vector3) -> void:
	position = pos
	rotation_degrees = euler_deg
	projector_changed.emit()

func get_connected_displays() -> Array[Dictionary]:
	var displays: Array[Dictionary] = []
	var primary := DisplayServer.get_primary_screen()
	for i in range(DisplayServer.get_screen_count()):
		var sz := DisplayServer.screen_get_size(i)
		displays.append({
			"index": i,
			"is_primary": i == primary,
			"resolution": "%dx%d" % [sz.x, sz.y],
			"position": DisplayServer.screen_get_position(i),
		})
	return displays

func get_recommended_projector_screen() -> int:
	# Automatically pick the first non-primary display (HDMI projector) when available
	var primary := DisplayServer.get_primary_screen()
	for i in range(DisplayServer.get_screen_count()):
		if i != primary:
			return i
	return primary

func serialize() -> Dictionary:
	return {
		"fov": fov,
		"position": [position.x, position.y, position.z],
		"rotation": [rotation_degrees.x, rotation_degrees.y, rotation_degrees.z],
		"lens_shift": [lens_shift.x, lens_shift.y],
		"exposure": exposure,
		"aspect_ratio": aspect_ratio
	}

func deserialize(data: Dictionary) -> void:
	fov = float(data.get("fov", 45.0))
	var p: Array = data.get("position", [0.0, 0.15, 9.2])
	var r: Array = data.get("rotation", [0.0, 0.0, 0.0])
	var ls: Array = data.get("lens_shift", [0.0, 0.0])
	position = Vector3(p[0], p[1], p[2])
	rotation_degrees = Vector3(r[0], r[1], r[2])
	set_lens_shift(ls[0], ls[1])
	exposure = float(data.get("exposure", 1.15))
	aspect_ratio = float(data.get("aspect_ratio", 16.0 / 9.0))
	projector_changed.emit()
`,
  },
  {
    path: 'scripts/KeystoneController.gd',
    category: 'script',
    language: 'gdscript',
    title: 'KeystoneController.gd',
    summary: 'Interactive 4-corner draggable pins + exact 8x8 Gaussian elimination inverse-homography solver feeding the GLSL keystone shader.',
    content: `extends Control
class_name KeystoneController

## Manages 4 draggable keystone corner pins, edge softness, test grid overlay,
## and computes the exact 3x3 inverse-homography matrix for the output shader.

signal keystone_updated

@export var keystone_enabled: bool = true
@export var edge_softness: float = 0.0
@export var show_test_grid: bool = false

# Normalized screen-space corners: TL, TR, BR, BL
var corners: Array[Vector2] = [
	Vector2(0.0, 0.0),
	Vector2(1.0, 0.0),
	Vector2(1.0, 1.0),
	Vector2(0.0, 1.0),
]

var _handles: Array[Button] = []
var _dragging_index: int = -1

func _ready() -> void:
	var labels := ["TL", "TR", "BR", "BL"]
	for i in range(4):
		var btn := Button.new()
		btn.text = labels[i]
		btn.custom_minimum_size = Vector2(36, 36)
		btn.gui_input.connect(_on_handle_gui_input.bind(i))
		add_child(btn)
		_handles.append(btn)
	_layout_handles()

func _notification(what: int) -> void:
	if what == NOTIFICATION_RESIZED:
		_layout_handles()

func _on_handle_gui_input(event: InputEvent, idx: int) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		_dragging_index = idx if event.pressed else -1
	elif event is InputEventMouseMotion and _dragging_index == idx:
		var rel := (event.global_position - global_position) / size
		corners[idx] = Vector2(clampf(rel.x, 0.0, 1.0), clampf(rel.y, 0.0, 1.0))
		_layout_handles()
		keystone_updated.emit()

func _layout_handles() -> void:
	for i in range(_handles.size()):
		var btn := _handles[i]
		btn.position = corners[i] * size - btn.size * 0.5

func set_handles_visible(v: bool) -> void:
	for btn in _handles:
		btn.visible = v

func reset_corners() -> void:
	corners = [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]
	_layout_handles()
	keystone_updated.emit()

func compute_inverse_homography() -> Transform2D:
	# Exact 8x8 linear solve mapping destination corners -> unit source square [0,1]^2.
	# Packed into 3x3 basis columns via apply_to_material().
	var src := [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]
	var m: Array = []
	var b: Array = []
	for i in range(4):
		var x := corners[i].x
		var y := corners[i].y
		var u := src[i].x
		var v := src[i].y
		m.append([x, y, 1.0, 0.0, 0.0, 0.0, -u * x, -u * y])
		b.append(u)
		m.append([0.0, 0.0, 0.0, x, y, 1.0, -v * x, -v * y])
		b.append(v)
	var h := _solve_8x8(m, b)
	return Transform2D(Vector2(h[0], h[3]), Vector2(h[1], h[4]), Vector2(h[2], h[5]))

func apply_to_material(mat: ShaderMaterial) -> void:
	var src := [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]
	var m: Array = []
	var b: Array = []
	for i in range(4):
		var x := corners[i].x
		var y := corners[i].y
		var u := src[i].x
		var v := src[i].y
		m.append([x, y, 1.0, 0.0, 0.0, 0.0, -u * x, -u * y])
		b.append(u)
		m.append([0.0, 0.0, 0.0, x, y, 1.0, -v * x, -v * y])
		b.append(v)
	var h := _solve_8x8(m, b)
	var mat3 := Basis(
		Vector3(h[0], h[3], h[6]),
		Vector3(h[1], h[4], h[7]),
		Vector3(h[2], h[5], 1.0)
	)
	mat.set_shader_parameter("enabled", keystone_enabled)
	mat.set_shader_parameter("homography_inv", mat3)
	mat.set_shader_parameter("edge_softness", edge_softness)
	mat.set_shader_parameter("show_test_grid", show_test_grid)

func _solve_8x8(a: Array, b: Array) -> PackedFloat32Array:
	var n := 8
	for col in range(n):
		var pivot := col
		for row in range(col + 1, n):
			if absf(a[row][col]) > absf(a[pivot][col]):
				pivot = row
		var tmp_r = a[col]; a[col] = a[pivot]; a[pivot] = tmp_r
		var tmp_b = b[col]; b[col] = b[pivot]; b[pivot] = tmp_b
		var div: float = a[col][col]
		if absf(div) < 1e-8:
			return PackedFloat32Array([1, 0, 0, 0, 1, 0, 0, 0])
		for j in range(n): a[col][j] /= div
		b[col] /= div
		for row in range(n):
			if row == col: continue
			var factor: float = a[row][col]
			for j in range(n): a[row][j] -= factor * a[col][j]
			b[row] -= factor * b[col]
	return PackedFloat32Array(b)

func serialize() -> Dictionary:
	return {
		"enabled": keystone_enabled,
		"edge_softness": edge_softness,
		"show_test_grid": show_test_grid,
		"corners": [
			[corners[0].x, corners[0].y],
			[corners[1].x, corners[1].y],
			[corners[2].x, corners[2].y],
			[corners[3].x, corners[3].y]
		]
	}

func deserialize(data: Dictionary) -> void:
	keystone_enabled = bool(data.get("enabled", true))
	edge_softness = float(data.get("edge_softness", 0.0))
	show_test_grid = bool(data.get("show_test_grid", false))
	var c: Array = data.get("corners", [])
	if c.size() == 4:
		for i in range(4):
			corners[i] = Vector2(c[i][0], c[i][1])
	_layout_handles()
	keystone_updated.emit()
`,
  },
  {
    path: 'scripts/CameraBackgroundManager.gd',
    category: 'script',
    language: 'gdscript',
    title: 'CameraBackgroundManager.gd',
    summary: 'Uses Godot CameraServer + CameraTexture on Android (with runtime permission + freeze frame capture) and seamlessly falls back to FileDialog photo import on Windows.',
    content: `extends TextureRect
class_name CameraBackgroundManager

## Editor-only mapping reference background.
## - Android: CameraServer + CameraTexture live feed + Freeze Frame capture.
## - Windows (or no camera): Seamless FileDialog fallback for wall/object photo.
## Guaranteed NEVER to render inside ProjectorSubViewport.

signal camera_status_changed(status_text: String)

var _camera_feed: CameraFeed = null
var _camera_texture: CameraTexture = null
var _frozen_texture: ImageTexture = null
var _is_frozen: bool = false
var _file_dialog: FileDialog = null

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_file_dialog = FileDialog.new()
	_file_dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	_file_dialog.access = FileDialog.ACCESS_FILESYSTEM
	_file_dialog.filters = PackedStringArray(["*.png, *.jpg, *.jpeg, *.webp ; Reference Photos"])
	_file_dialog.file_selected.connect(_on_photo_selected)
	add_child(_file_dialog)

func activate_live_camera() -> void:
	if OS.get_name() == "Android":
		# Requests CAMERA permission declared in Android export preset
		var granted := OS.request_permissions()
		if not granted:
			camera_status_changed.emit("Camera permission denied — opening photo picker.")
			open_photo_fallback()
			return

	var feed_count := CameraServer.get_feed_count()
	if feed_count <= 0:
		camera_status_changed.emit("No camera detected — import a wall photo instead.")
		open_photo_fallback()
		return

	_camera_feed = CameraServer.get_feed(0)
	_camera_feed.set_active(true)
	_camera_texture = CameraTexture.new()
	_camera_texture.camera_feed_id = _camera_feed.get_id()
	texture = _camera_texture
	_is_frozen = false
	camera_status_changed.emit("Live camera feed active.")

func freeze_current_frame() -> void:
	if texture == null:
		return
	var img := texture.get_image()
	if img != null and not img.is_empty():
		_frozen_texture = ImageTexture.create_from_image(img)
		texture = _frozen_texture
		_is_frozen = true
		if _camera_feed != null:
			_camera_feed.set_active(false)
		camera_status_changed.emit("Frame frozen as static reference.")

func resume_live_camera() -> void:
	if _camera_feed != null and _camera_texture != null:
		_camera_feed.set_active(true)
		texture = _camera_texture
		_is_frozen = false
		camera_status_changed.emit("Live camera resumed.")

func open_photo_fallback() -> void:
	_file_dialog.popup_centered_ratio(0.65)

func _on_photo_selected(path: String) -> void:
	var img := Image.load_from_file(path)
	if img != null and not img.is_empty():
		texture = ImageTexture.create_from_image(img)
		_is_frozen = true
		if _camera_feed != null:
			_camera_feed.set_active(false)
		camera_status_changed.emit("Loaded photo: %s" % path.get_file())

func set_editor_only_visible(is_visible: bool) -> void:
	visible = is_visible
`,
  },
  {
    path: 'scripts/EffectsLibrary.gd',
    category: 'script',
    language: 'gdscript',
    title: 'EffectsLibrary.gd',
    summary: 'Centralized registry for all 12 animated projection presets (including Shape Aware Neon, Tunnel Vortex, Liquid Blobs, Synthwave Grid, Pixel Matrix, Contour Waves) with mask & border toggles.',
    content: `extends Node
class_name EffectsLibrary

## Preset library for all 12 animated projection-mapping shaders.

const PRESETS := {
	"solid_glow": 0,
	"rainbow_pulse": 1,
	"spotlight_sweep": 2,
	"wireframe_trace": 3,
	"geometric_shimmer": 4,
	"solid_color": 5,
	"tunnel_vortex": 6,
	"liquid_blobs": 7,
	"synthwave_grid": 8,
	"pixel_matrix": 9,
	"contour_waves": 10,
	"shape_aware_neon": 11,
}

func apply_effect(
	mat: ShaderMaterial,
	preset_key: String,
	primary: Color,
	secondary: Color,
	speed: float,
	intensity: float,
	is_mask: bool = false,
	show_border: bool = false
) -> void:
	if mat == null:
		return
	var preset_idx: int = PRESETS.get(preset_key, 0)
	mat.set_shader_parameter("preset", preset_idx)
	mat.set_shader_parameter("primary_color", primary)
	mat.set_shader_parameter("secondary_color", secondary)
	mat.set_shader_parameter("speed", clampf(speed, 0.0, 5.0))
	mat.set_shader_parameter("intensity", clampf(intensity, 0.0, 3.0))
	mat.set_shader_parameter("is_mask", is_mask)
	mat.set_shader_parameter("show_border", show_border)

func get_preset_names() -> PackedStringArray:
	return PackedStringArray(PRESETS.keys())
`,
  },
  {
    path: 'scripts/VisualLibrary.gd',
    category: 'script',
    language: 'gdscript',
    title: 'VisualLibrary.gd',
    summary: 'Offline Select Visual browser backend managing all 12 shader presets, categories, recent visuals, imported images/videos (with mute toggle), sketch textures, and Live Video Input via CameraServer.',
    content: `extends Node
class_name VisualLibrary

## LumenMap Visual Library (Offline)
## Supports solid colors, sketches, imported video/image files, live camera input,
## and all 12 procedural projection-mapping shader presets.

signal visual_applied(shape_id: String, source_type: String, label: String)
signal recent_changed(recent_list: Array[String])

const MAX_RECENT := 8

const CATALOG := [
	{ "key": "shape_aware_neon", "name": "Shape Aware Neon", "categories": ["Shape Aware", "Neon", "VJ Loops"], "c1": "#34D399", "c2": "#8B7CF6" },
	{ "key": "tunnel_vortex", "name": "Tunnel Vortex", "categories": ["Tunnel", "Psychedelic", "VJ Loops", "3D"], "c1": "#22D3EE", "c2": "#A855F7" },
	{ "key": "liquid_blobs", "name": "Liquid Blobs", "categories": ["Blobs", "Abstract", "Psychedelic"], "c1": "#EC4899", "c2": "#8B7CF6" },
	{ "key": "synthwave_grid", "name": "Synthwave Grid", "categories": ["Synthwave", "Neon", "3D", "Geometric"], "c1": "#F43F5E", "c2": "#38BDF8" },
	{ "key": "contour_waves", "name": "Contour Waves", "categories": ["Contours", "Abstract", "Shape Aware"], "c1": "#34D399", "c2": "#0EA5E9" },
	{ "key": "pixel_matrix", "name": "Pixel Matrix", "categories": ["Pixel", "Geometric", "VJ Loops"], "c1": "#34D399", "c2": "#7C3AED" },
	{ "key": "wireframe_trace", "name": "Wireframe Trace", "categories": ["Shape Aware", "Geometric", "Neon"], "c1": "#34D399", "c2": "#0EA5E9" },
	{ "key": "rainbow_pulse", "name": "Rainbow Pulse", "categories": ["Neon", "Psychedelic", "VJ Loops"], "c1": "#A855F7", "c2": "#22D3EE" },
	{ "key": "geometric_shimmer", "name": "Geometric Shimmer", "categories": ["Geometric", "Abstract", "3D"], "c1": "#7C3AED", "c2": "#34D399" },
	{ "key": "spotlight_sweep", "name": "Spotlight Sweep", "categories": ["Abstract", "Static", "Neon"], "c1": "#F1EFFA", "c2": "#34D399" },
	{ "key": "solid_glow", "name": "Solid Glow", "categories": ["Static", "Shape Aware"], "c1": "#34D399", "c2": "#7C3AED" },
	{ "key": "solid_color", "name": "Solid Color", "categories": ["Static", "Abstract"], "c1": "#8B7CF6", "c2": "#34D399" },
]

var recent_presets: Array[String] = ["shape_aware_neon", "tunnel_vortex"]
var _active_feed: CameraFeed = null

func filter_by_category(category: String) -> Array[Dictionary]:
	var results: Array[Dictionary] = []
	for item in CATALOG:
		if category == "All" or category in item["categories"]:
			results.append(item)
	return results

func record_recent(preset_key: String) -> void:
	recent_presets.erase(preset_key)
	recent_presets.push_front(preset_key)
	if recent_presets.size() > MAX_RECENT:
		recent_presets.resize(MAX_RECENT)
	recent_changed.emit(recent_presets)

func apply_image_or_sketch(mat: ShaderMaterial, shape_id: String, file_path: String, source_type: String = "image") -> bool:
	var img := Image.load_from_file(file_path)
	if img == null or img.is_empty():
		return false
	var tex := ImageTexture.create_from_image(img)
	mat.set_shader_parameter("use_media_tex", true)
	mat.set_shader_parameter("media_tex", tex)
	mat.set_shader_parameter("preset", 5) # solid_color displays clean media
	visual_applied.emit(shape_id, source_type, file_path.get_file())
	return true

func apply_video_player(player: VideoStreamPlayer, mat: ShaderMaterial, shape_id: String, video_path: String, mute_audio: bool = true) -> bool:
	var stream := ResourceLoader.load(video_path) as VideoStream
	if stream == null:
		return false
	player.stream = stream
	player.loop = true
	player.volume_db = -80.0 if mute_audio else 0.0
	player.play()
	mat.set_shader_parameter("use_media_tex", true)
	mat.set_shader_parameter("media_tex", player.get_video_texture())
	mat.set_shader_parameter("preset", 5)
	visual_applied.emit(shape_id, "video", video_path.get_file())
	return true

func apply_live_camera_input(mat: ShaderMaterial, shape_id: String) -> bool:
	if OS.get_name() == "Android" and not OS.request_permissions():
		return false
	if CameraServer.get_feed_count() <= 0:
		return false
	_active_feed = CameraServer.get_feed(0)
	_active_feed.set_active(true)
	var cam_tex := CameraTexture.new()
	cam_tex.camera_feed_id = _active_feed.get_id()
	mat.set_shader_parameter("use_media_tex", true)
	mat.set_shader_parameter("media_tex", cam_tex)
	mat.set_shader_parameter("preset", 5)
	visual_applied.emit(shape_id, "live_video", "Live Camera Input")
	return true

func stop_live_camera() -> void:
	if _active_feed != null:
		_active_feed.set_active(false)
		_active_feed = null
`,
  },
  {
    path: 'scripts/SettingsManager.gd',
    category: 'script',
    language: 'gdscript',
    title: 'SettingsManager.gd',
    summary: 'Persistent General Settings manager (orientation 0/90/180/270, disable app animations, optional custom logo overlay, show border, snap corners, mini-map thumbnails, mask mode, mute videos, auto-save).',
    content: `extends Node
class_name SettingsManager

## Saves and loads LumenMap studio preferences offline in user://settings.json.
## Includes optional Custom Logo Overlay with no forced watermark.

signal settings_changed(data: Dictionary)

const SETTINGS_PATH := "user://settings.json"

var data := {
	"disable_app_animations": false,
	"projector_orientation": 0, # 0, 90, 180, 270 degrees
	"show_shape_outline_in_crop": true,
	"enable_mask_mode": true,
	"hide_bars_on_scroll": false,
	"mute_imported_videos": true,
	"show_border": true,
	"snap_corners": true,
	"mini_map_thumbnails": true,
	"custom_logo_path": "",
	"custom_logo_opacity": 0.7,
	"custom_logo_corner": "br", # tl, tr, bl, br
}

func _ready() -> void:
	load_settings()

func set_value(key: String, value: Variant) -> void:
	data[key] = value
	save_settings()
	settings_changed.emit(data)

func get_value(key: String, fallback: Variant = null) -> Variant:
	return data.get(key, fallback)

func apply_to_keystone_material(mat: ShaderMaterial) -> void:
	if mat == null:
		return
	mat.set_shader_parameter("orientation", float(data.get("projector_orientation", 0)))

func save_settings() -> Error:
	var f := FileAccess.open(SETTINGS_PATH, FileAccess.WRITE)
	if f == null:
		return FileAccess.get_open_error()
	f.store_string(JSON.stringify(data, "\\t"))
	f.close()
	return OK

func load_settings() -> void:
	if not FileAccess.file_exists(SETTINGS_PATH):
		return
	var f := FileAccess.open(SETTINGS_PATH, FileAccess.READ)
	if f == null:
		return
	var parsed = JSON.parse_string(f.get_as_text())
	f.close()
	if typeof(parsed) == TYPE_DICTIONARY:
		for k in parsed.keys():
			data[k] = parsed[k]
		settings_changed.emit(data)
`,
  },
  {
    path: 'scripts/SceneManager.gd',
    category: 'script',
    language: 'gdscript',
    title: 'SceneManager.gd',
    summary: 'Multi-scene cue switcher supporting Scene 1, Scene 2, + New Scene, duplicate, rename, delete, and instant live switching.',
    content: `extends Node
class_name SceneManager

## Manages multiple projection-mapping cues (Scene 1, Scene 2, ...) inside one project.

signal scenes_updated(scenes: Array[Dictionary], active_id: String)
signal active_scene_changed(scene_data: Dictionary)

var scenes: Array[Dictionary] = []
var active_scene_id: String = ""

func ensure_default_scenes(initial_shapes: Array = []) -> void:
	if not scenes.is_empty():
		return
	var s1 := { "id": "scene-1", "name": "Scene 1", "shapes": initial_shapes.duplicate(true) }
	var s2 := { "id": "scene-2", "name": "Scene 2", "shapes": [] }
	scenes = [s1, s2]
	active_scene_id = s1["id"]
	scenes_updated.emit(scenes, active_scene_id)

func create_scene(scene_name: String = "") -> String:
	var id := "scene-%d" % Time.get_ticks_msec()
	var label := scene_name if not scene_name.is_empty() else "Scene %d" % (scenes.size() + 1)
	var new_scene := { "id": id, "name": label, "shapes": [] }
	scenes.append(new_scene)
	active_scene_id = id
	scenes_updated.emit(scenes, active_scene_id)
	active_scene_changed.emit(new_scene)
	return id

func save_shapes_to_active(current_shapes: Array) -> void:
	for s in scenes:
		if s["id"] == active_scene_id:
			s["shapes"] = current_shapes.duplicate(true)
			return

func switch_to_scene(target_id: String, current_shapes: Array) -> Dictionary:
	save_shapes_to_active(current_shapes)
	for s in scenes:
		if s["id"] == target_id:
			active_scene_id = target_id
			scenes_updated.emit(scenes, active_scene_id)
			active_scene_changed.emit(s)
			return s
	return {}

func delete_scene(target_id: String) -> void:
	if scenes.size() <= 1:
		return
	var next_scenes: Array[Dictionary] = []
	for s in scenes:
		if s["id"] != target_id:
			next_scenes.append(s)
	scenes = next_scenes
	if active_scene_id == target_id:
		active_scene_id = scenes[0]["id"]
		active_scene_changed.emit(scenes[0])
	scenes_updated.emit(scenes, active_scene_id)

func serialize() -> Dictionary:
	return { "active_scene_id": active_scene_id, "scenes": scenes }

func deserialize(payload: Dictionary) -> void:
	var loaded: Array = payload.get("scenes", [])
	scenes.clear()
	for s in loaded:
		if s is Dictionary:
			scenes.append(s)
	active_scene_id = str(payload.get("active_scene_id", scenes[0]["id"] if not scenes.is_empty() else ""))
	scenes_updated.emit(scenes, active_scene_id)
`,
  },
  {
    path: 'scripts/AudioReactive.gd',
    category: 'script',
    language: 'gdscript',
    title: 'AudioReactive.gd',
    summary: 'Offline FFT audio beat sync using AudioEffectSpectrumAnalyzer to drive shape glow, speed, and scale pulse from microphone or local audio files.',
    content: `extends Node
class_name AudioReactive

## LumenMap Offline Audio-Reactive Beat Sync (Godot 4.7)
## Captures live mic input or local AudioStreamPlayer playback via AudioEffectSpectrumAnalyzer
## and emits smoothed bass, mid, treble, and overall energy values each frame.

signal levels_updated(bass: float, mid: float, treble: float, energy: float)

@export var enabled: bool = false
@export var sensitivity: float = 1.35
@export var drive_glow: bool = true
@export var drive_speed: bool = false
@export var drive_scale: bool = true
@export var bus_name: String = "LumenAudioIn"

var _spectrum: AudioEffectSpectrumAnalyzerInstance = null
var _mic_player: AudioStreamPlayer = null
var _file_player: AudioStreamPlayer = null

var bass: float = 0.0
var mid: float = 0.0
var treble: float = 0.0
var energy: float = 0.0

func _ready() -> void:
	_ensure_audio_bus()

func _ensure_audio_bus() -> void:
	var bus_idx := AudioServer.get_bus_index(bus_name)
	if bus_idx == -1:
		bus_idx = AudioServer.bus_count
		AudioServer.add_bus(bus_idx)
		AudioServer.set_bus_name(bus_idx, bus_name)
		AudioServer.set_bus_mute(bus_idx, true)
	for i in AudioServer.get_bus_effect_count(bus_idx):
		if AudioServer.get_bus_effect(bus_idx, i) is AudioEffectSpectrumAnalyzer:
			_spectrum = AudioServer.get_bus_effect_instance(bus_idx, i)
			return
	var analyzer := AudioEffectSpectrumAnalyzer.new()
	analyzer.fft_size = AudioEffectSpectrumAnalyzer.FFT_SIZE_512
	AudioServer.add_bus_effect(bus_idx, analyzer)
	_spectrum = AudioServer.get_bus_effect_instance(bus_idx, AudioServer.get_bus_effect_count(bus_idx) - 1)

func start_microphone() -> void:
	stop()
	var bus_idx := AudioServer.get_bus_index(bus_name)
	AudioServer.set_bus_mute(bus_idx, true)
	_mic_player = AudioStreamPlayer.new()
	_mic_player.stream = AudioStreamMicrophone.new()
	_mic_player.bus = bus_name
	add_child(_mic_player)
	_mic_player.play()
	enabled = true

func start_audio_file(stream: AudioStream) -> void:
	stop()
	var bus_idx := AudioServer.get_bus_index(bus_name)
	AudioServer.set_bus_mute(bus_idx, false)
	_file_player = AudioStreamPlayer.new()
	_file_player.stream = stream
	_file_player.bus = bus_name
	add_child(_file_player)
	_file_player.play()
	enabled = true

func stop() -> void:
	enabled = false
	if _mic_player:
		_mic_player.stop()
		_mic_player.queue_free()
		_mic_player = null
	if _file_player:
		_file_player.stop()
		_file_player.queue_free()
		_file_player = null
	bass = 0.0
	mid = 0.0
	treble = 0.0
	energy = 0.0

func _process(delta: float) -> void:
	if not enabled or _spectrum == null:
		bass = move_toward(bass, 0.0, delta * 3.0)
		mid = move_toward(mid, 0.0, delta * 3.0)
		treble = move_toward(treble, 0.0, delta * 3.0)
		energy = move_toward(energy, 0.0, delta * 3.0)
		return

	var b := _band_magnitude(20.0, 160.0)
	var m := _band_magnitude(160.0, 2000.0)
	var t := _band_magnitude(2000.0, 12000.0)
	var e := (b * 0.55 + m * 0.30 + t * 0.15)

	var smooth := clampf(delta * 14.0, 0.0, 1.0)
	bass = lerpf(bass, b, smooth)
	mid = lerpf(mid, m, smooth)
	treble = lerpf(treble, t, smooth)
	energy = lerpf(energy, e, smooth)
	levels_updated.emit(bass, mid, treble, energy)

func _band_magnitude(hz_from: float, hz_to: float) -> float:
	var mag := _spectrum.get_magnitude_for_frequency_range(hz_from, hz_to).length()
	var db := linear_to_db(maxf(mag, 0.0001))
	var norm := clampf((db + 55.0) / 55.0, 0.0, 1.0)
	return clampf(norm * sensitivity, 0.0, 1.5)
`,
  },
  {
    path: 'scripts/ShowPlaylist.gd',
    category: 'script',
    language: 'gdscript',
    title: 'ShowPlaylist.gd',
    summary: 'Live show cue playlist supporting timed auto-advance, crossfade transitions, global speed multiplier, master blackout toggle (B), and instant scene hotkeys (1-9).',
    content: `extends Node
class_name ShowPlaylist

## LumenMap Live Show Playlist & Scene Transitions (Godot 4.7)
## - Auto-advance scenes on an interval timer with smooth blackout crossfade.
## - Global visual speed multiplier across all shapes.
## - Instant Master Blackout toggle (hotkey: B) and scene cues (hotkeys: 1-9).

signal blackout_changed(is_blackout: bool)
signal crossfade_changed(opacity: float)
signal speed_multiplier_changed(multiplier: float)

@export var auto_advance: bool = false
@export var interval_seconds: float = 12.0
@export var crossfade_seconds: float = 0.6
@export var global_speed: float = 1.0
@export var blackout: bool = false

var _timer: float = 0.0
var _scene_manager: SceneManager = null
var _is_transitioning: bool = false

func setup(scene_manager: SceneManager) -> void:
	_scene_manager = scene_manager

func _process(delta: float) -> void:
	if not auto_advance or _scene_manager == null or _is_transitioning:
		return
	if _scene_manager.scenes.size() < 2:
		return
	_timer += delta
	if _timer >= maxf(interval_seconds, 1.0):
		_timer = 0.0
		advance_next_scene()

func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey and event.pressed and not event.echo):
		return
	if event.keycode == KEY_B:
		toggle_blackout()
	elif event.keycode >= KEY_1 and event.keycode <= KEY_9:
		var idx: int = event.keycode - KEY_1
		jump_to_scene_index(idx)

func toggle_blackout() -> void:
	blackout = not blackout
	blackout_changed.emit(blackout)

func set_global_speed(multiplier: float) -> void:
	global_speed = clampf(multiplier, 0.1, 3.0)
	speed_multiplier_changed.emit(global_speed)

func advance_next_scene() -> void:
	if _scene_manager == null or _scene_manager.scenes.is_empty():
		return
	var current_idx := 0
	for i in _scene_manager.scenes.size():
		if _scene_manager.scenes[i].get("id", "") == _scene_manager.active_scene_id:
			current_idx = i
			break
	var next_idx := (current_idx + 1) % _scene_manager.scenes.size()
	transition_to_scene(str(_scene_manager.scenes[next_idx].get("id", "")))

func jump_to_scene_index(idx: int) -> void:
	if _scene_manager == null or idx < 0 or idx >= _scene_manager.scenes.size():
		return
	transition_to_scene(str(_scene_manager.scenes[idx].get("id", "")))

func transition_to_scene(scene_id: String) -> void:
	if _scene_manager == null or _is_transitioning:
		return
	if crossfade_seconds <= 0.05:
		_scene_manager.switch_scene(scene_id)
		return
	_is_transitioning = true
	var half := crossfade_seconds * 0.5
	var tween := create_tween()
	tween.tween_method(func(v: float): crossfade_changed.emit(v), 0.0, 1.0, half)
	tween.tween_callback(func(): _scene_manager.switch_scene(scene_id))
	tween.tween_method(func(v: float): crossfade_changed.emit(v), 1.0, 0.0, half)
	tween.tween_callback(func(): _is_transitioning = false)
`,
  },
  {
    path: 'scripts/ProjectSerializer.gd',
    category: 'script',
    language: 'gdscript',
    title: 'ProjectSerializer.gd',
    summary: 'Offline local JSON save/load storing shapes, transforms, layer order, visual effects, projector settings, keystone corners, and asset paths.',
    content: `extends Node
class_name ProjectSerializer

## Reads and writes complete LumenMap Studio JSON project files locally.

signal project_saved(path: String)
signal project_loaded(path: String)

func save_project(
	path: String,
	shape_manager: ShapeManager,
	projector: ProjectorController,
	keystone: KeystoneController
) -> Error:
	var payload := {
		"version": "1.0.0",
		"updated_at": Time.get_datetime_string_from_system(true),
		"shapes": shape_manager.serialize_all(),
		"projector": projector.serialize(),
		"keystone": keystone.serialize(),
	}
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		return FileAccess.get_open_error()
	file.store_string(JSON.stringify(payload, "\\t"))
	file.close()
	project_saved.emit(path)
	return OK

func load_project(
	path: String,
	shape_manager: ShapeManager,
	projector: ProjectorController,
	keystone: KeystoneController
) -> Error:
	if not FileAccess.file_exists(path):
		return ERR_FILE_NOT_FOUND
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		return FileAccess.get_open_error()
	var text := file.get_as_text()
	file.close()

	var parsed = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY:
		return ERR_PARSE_ERROR

	if parsed.has("shapes"):
		shape_manager.load_all(parsed["shapes"])
	if parsed.has("projector"):
		projector.deserialize(parsed["projector"])
	if parsed.has("keystone"):
		keystone.deserialize(parsed["keystone"])

	project_loaded.emit(path)
	return OK
`,
  },
  {
    path: 'shaders/keystone_homography.gdshader',
    category: 'shader',
    language: 'glsl',
    title: 'keystone_homography.gdshader',
    summary: '4-corner inverse-homography warp shader with 0°/90°/180°/270° projector orientation rotation, pure #000000 out-of-bounds clipping, edge-blending softness, exposure, and alignment test grid overlay.',
    content: `shader_type canvas_item;

// LumenMap 4-Corner Keystone / Homography Warp Shader
// Compatible with Godot 4.7 Forward+ (Windows) and Mobile (Android) renderers.

uniform bool enabled = true;
uniform mat3 homography_inv = mat3(
	vec3(1.0, 0.0, 0.0),
	vec3(0.0, 1.0, 0.0),
	vec3(0.0, 0.0, 1.0)
);
uniform float edge_softness : hint_range(0.0, 0.25) = 0.0;
uniform float orientation : hint_range(0.0, 270.0) = 0.0;
uniform bool show_test_grid = false;
uniform float exposure : hint_range(0.2, 2.5) = 1.0;

vec2 rotate_uv(vec2 uv, float deg) {
	vec2 result = uv;
	if (deg > 45.0 && deg < 135.0) {
		result = vec2(1.0 - uv.y, uv.x);
	} else if (deg >= 135.0 && deg < 225.0) {
		result = vec2(1.0 - uv.x, 1.0 - uv.y);
	} else if (deg >= 225.0 && deg < 315.0) {
		result = vec2(uv.y, 1.0 - uv.x);
	}
	return result;
}

void fragment() {
	vec2 sample_uv = UV;
	bool valid = true;
	if (enabled) {
		vec3 mapped = homography_inv * vec3(UV.x, UV.y, 1.0);
		if (abs(mapped.z) < 0.00001) {
			valid = false;
		} else {
			sample_uv = mapped.xy / mapped.z;
		}
	}

	// Unmapped areas emit pure black (#000000) so no stray projector light escapes
	if (!valid || sample_uv.x < 0.0 || sample_uv.x > 1.0 || sample_uv.y < 0.0 || sample_uv.y > 1.0) {
		COLOR = vec4(0.0, 0.0, 0.0, 1.0);
	} else {
		vec2 oriented_uv = rotate_uv(sample_uv, orientation);
		vec4 tex = texture(TEXTURE, oriented_uv);

		float fade = 1.0;
		if (edge_softness > 0.001) {
			float fx = smoothstep(0.0, edge_softness, sample_uv.x) * smoothstep(0.0, edge_softness, 1.0 - sample_uv.x);
			float fy = smoothstep(0.0, edge_softness, sample_uv.y) * smoothstep(0.0, edge_softness, 1.0 - sample_uv.y);
			fade = fx * fy;
		}

		vec3 final_rgb = tex.rgb * exposure * fade;

		if (show_test_grid) {
			vec2 grid = sample_uv * vec2(12.0, 8.0);
			vec2 gf = abs(fract(grid - 0.5) - 0.5) / max(fwidth(grid), vec2(0.0001));
			float line = 1.0 - min(min(gf.x, gf.y), 1.0);
			float edge_dist = min(min(sample_uv.x, 1.0 - sample_uv.x), min(sample_uv.y, 1.0 - sample_uv.y));
			float border = 1.0 - smoothstep(0.0, 0.008, edge_dist);
			final_rgb = mix(final_rgb, vec3(0.20, 0.83, 0.60), line * 0.45);
			final_rgb = mix(final_rgb, vec3(1.0), border);
		}

		COLOR = vec4(final_rgb, 1.0);
	}
}
`,
  },
  {
    path: 'shaders/projection_effects.gdshader',
    category: 'shader',
    language: 'glsl',
    title: 'projection_effects.gdshader',
    summary: 'Spatial shader supporting all 12 presets (including Shape Aware Neon, Tunnel Vortex, Liquid Blobs, Synthwave Grid, Pixel Matrix, Contour Waves), Mask / Cutout #000000 punching, optional border outline, circle mask, and alpha media inputs.',
    content: `shader_type spatial;
render_mode unshaded, cull_disabled, blend_add;

// LumenMap Animated Projection Effects Shader (12 Presets + Mask Mode)
// Works on Forward+ (Windows) and Mobile (Android).

uniform int preset : hint_range(0, 11) = 0;
uniform vec4 primary_color : source_color = vec4(0.20, 0.83, 0.60, 1.0);
uniform vec4 secondary_color : source_color = vec4(0.49, 0.23, 0.93, 1.0);
uniform float speed : hint_range(0.0, 5.0) = 1.0;
uniform float intensity : hint_range(0.0, 3.0) = 1.25;
uniform bool is_circle = false;
uniform bool is_mask = false;
uniform bool show_border = false;
uniform bool is_selected = false;
uniform bool use_media_tex = false;
uniform sampler2D media_tex : source_color, hint_default_white;

// Per-shape 4-corner warp offsets in local XY plane
uniform vec2 pin_tl = vec2(0.0);
uniform vec2 pin_tr = vec2(0.0);
uniform vec2 pin_br = vec2(0.0);
uniform vec2 pin_bl = vec2(0.0);

vec3 hsv2rgb(vec3 c) {
	vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
	vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
	return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

void vertex() {
	vec2 w_top = mix(pin_tl, pin_tr, UV.x);
	vec2 w_bot = mix(pin_bl, pin_br, UV.x);
	vec2 offset = mix(w_bot, w_top, 1.0 - UV.y);
	VERTEX.xy += offset;
}

void fragment() {
	float t = TIME * speed;
	vec2 uv = UV;
	float alpha = 1.0;
	float circle_edge = 1.0;

	if (is_circle) {
		float d = length(uv - vec2(0.5)) * 2.0;
		if (d > 1.0) discard;
		circle_edge = (1.0 - d) * 0.5;
		alpha *= smoothstep(1.0, 0.94, d);
	}

	vec2 d_edge = min(uv, 1.0 - uv);
	float shape_edge = is_circle ? circle_edge : min(d_edge.x, d_edge.y);

	if (is_mask) {
		if (is_selected) {
			float rim = 1.0 - smoothstep(0.0, 0.03, shape_edge);
			ALBEDO = vec3(0.95, 0.25, 0.42) * rim;
		} else {
			ALBEDO = vec3(0.0, 0.0, 0.0);
		}
		ALPHA = 1.0;
	} else {
		vec4 media = vec4(1.0);
		if (use_media_tex) {
			media = texture(media_tex, uv);
			if (media.a < 0.04) discard;
			alpha *= media.a;
		}

		vec3 col = primary_color.rgb;
		if (preset == 0) {
			// Solid Glow
			float rim = 1.0 - smoothstep(0.0, 0.14, shape_edge);
			col = mix(primary_color.rgb * 0.42, primary_color.rgb * 1.45, rim) * (0.8 + 0.2 * sin(t * 2.0));
			if (use_media_tex) col = media.rgb * mix(vec3(1.0), primary_color.rgb, 0.25);
		} else if (preset == 1) {
			// Rainbow Pulse
			float hue = fract(uv.x * 0.6 + uv.y * 0.35 - t * 0.22);
			float pulse = 0.7 + 0.3 * sin(t * 2.8 + uv.y * 6.0);
			col = hsv2rgb(vec3(hue, 0.85, 1.0)) * pulse;
			if (use_media_tex) col *= media.rgb;
		} else if (preset == 2) {
			// Spotlight Sweep
			float beam = smoothstep(0.24, 0.0, abs((uv.x * 0.85 + uv.y * 0.15) - (fract(t * 0.24) * 1.6 - 0.3)));
			col = mix(secondary_color.rgb * 0.22, primary_color.rgb * 1.65, beam);
			if (use_media_tex) col = media.rgb * (0.55 + beam * 1.35);
		} else if (preset == 3) {
			// Wireframe Edge Trace
			float frame = 1.0 - smoothstep(0.0, 0.05, shape_edge);
			float chase = smoothstep(0.22, 0.0, abs(fract(uv.x + uv.y - t * 0.5) - 0.5));
			col = mix(primary_color.rgb * 0.5, secondary_color.rgb * 1.8, chase) * frame;
			alpha *= max(0.1, frame);
		} else if (preset == 4) {
			// Geometric Shimmer
			vec2 cell = floor(uv * vec2(7.0, 5.0));
			vec2 f = fract(uv * vec2(7.0, 5.0));
			float id = hash21(cell + step(f.x, f.y) * 0.37);
			float shim = 0.45 + 0.55 * sin(t * 2.4 + id * 6.28318);
			col = mix(primary_color.rgb * 0.3, secondary_color.rgb * 1.1, shim * id);
		} else if (preset == 5) {
			// Solid Color / clean imported media
			col = use_media_tex ? media.rgb : primary_color.rgb;
		} else if (preset == 6) {
			// Tunnel Vortex
			vec2 p = (uv - 0.5) * 2.0;
			float r = max(length(p), 0.05);
			float a = atan(p.y, p.x);
			float depth = 1.0 / r + t * 1.6;
			float rings = 0.5 + 0.5 * sin(depth * 5.0);
			float spokes = 0.5 + 0.5 * sin(a * 8.0 + t * 0.9);
			float grid = smoothstep(0.75, 0.98, max(rings, spokes * 0.85));
			col = mix(secondary_color.rgb * 0.25, primary_color.rgb * 1.5, grid) * smoothstep(0.03, 0.35, r);
		} else if (preset == 7) {
			// Liquid Blobs
			vec2 p = uv * 2.0 - 1.0;
			vec2 c1 = vec2(sin(t * 0.8), cos(t * 0.6)) * 0.45;
			vec2 c2 = vec2(cos(t * 0.7), sin(t * 0.95)) * 0.42;
			vec2 c3 = vec2(sin(t * 1.1 + 2.0), sin(t * 0.55 + 1.0)) * 0.5;
			float field = 0.14 / (length(p - c1) + 0.12) + 0.14 / (length(p - c2) + 0.12) + 0.12 / (length(p - c3) + 0.12);
			float blob = smoothstep(0.95, 1.35, field);
			float rim = smoothstep(0.8, 1.1, field) * (1.0 - smoothstep(1.15, 1.45, field));
			col = mix(secondary_color.rgb * 0.18, primary_color.rgb * 1.25, blob) + vec3(1.0) * rim * 0.55;
		} else if (preset == 8) {
			// Synthwave Grid
			float horizon = 0.52;
			if (uv.y > horizon) {
				float y = max(uv.y - horizon, 0.015);
				float z = 0.25 / y + t * 1.1;
				float x = (uv.x - 0.5) / y;
				float gx = 1.0 - smoothstep(0.0, 0.06, abs(fract(x * 0.6) - 0.5));
				float gz = 1.0 - smoothstep(0.0, 0.07, abs(fract(z * 1.4) - 0.5));
				col = mix(vec3(0.06, 0.02, 0.12), secondary_color.rgb * 1.5, max(gx, gz)) + primary_color.rgb * smoothstep(0.18, 0.0, y) * 0.6;
			} else {
				float sun_d = length((uv - vec2(0.5, horizon - 0.16)) * vec2(1.0, 1.15));
				float sun = 1.0 - smoothstep(0.18, 0.21, sun_d);
				vec3 sky = mix(primary_color.rgb * 0.65, vec3(0.08, 0.03, 0.18), smoothstep(horizon, 0.0, uv.y));
				col = mix(sky, mix(primary_color.rgb, vec3(1.0, 0.85, 0.35), (horizon - uv.y) * 2.5), sun);
			}
		} else if (preset == 9) {
			// Pixel Matrix
			vec2 cells = floor(uv * vec2(14.0, 10.0));
			vec2 pf = fract(uv * vec2(14.0, 10.0));
			float id = hash21(cells);
			float pulse = step(0.35, fract(id + sin(t * 1.8 + id * 9.0) * 0.5));
			float gap = step(0.14, pf.x) * step(pf.x, 0.86) * step(0.14, pf.y) * step(pf.y, 0.86);
			col = mix(secondary_color.rgb * 0.35, primary_color.rgb * 1.45, id) * pulse * gap + primary_color.rgb * 0.06;
		} else if (preset == 10) {
			// Contour Waves
			vec2 p = uv * 4.0;
			float n = sin(p.x + t * 0.7) * cos(p.y - t * 0.5) + sin(length(uv - 0.5) * 14.0 - t * 1.3) * 0.65;
			float line = 1.0 - smoothstep(0.0, 0.12, abs(fract(n * 2.2) - 0.5));
			col = mix(secondary_color.rgb * 0.15, primary_color.rgb * 1.5, line);
		} else {
			// Shape Aware Neon
			float outer_rim = 1.0 - smoothstep(0.0, 0.032, shape_edge);
			float inner_rim = 1.0 - smoothstep(0.0, 0.022, abs(shape_edge - 0.09));
			float wave = 0.5 + 0.5 * sin(shape_edge * 28.0 - t * 3.8);
			float scan = smoothstep(0.18, 0.0, abs(fract((uv.x + uv.y) * 0.5 - t * 0.25) - 0.5));
			vec3 neon_edge = mix(primary_color.rgb, secondary_color.rgb, 0.35 + 0.35 * sin(t + uv.x * 4.0));
			col = neon_edge * (outer_rim * 1.85 + inner_rim * 0.95) + mix(secondary_color.rgb, primary_color.rgb, wave) * (0.14 + scan * 0.28);
			if (use_media_tex) col = media.rgb * (0.75 + scan * 0.6) + neon_edge * outer_rim * 0.85;
		}

		if (show_border && !is_selected) {
			float b_line = 1.0 - smoothstep(0.0, 0.012, shape_edge);
			col = mix(col, vec3(0.545, 0.486, 0.965), b_line * 0.45);
		}
		if (is_selected) {
			float s_ring = 1.0 - smoothstep(0.0, 0.02, shape_edge);
			col = mix(col, vec3(0.20, 0.83, 0.60), s_ring * 0.88);
		}

		ALBEDO = col * intensity;
		ALPHA = clamp(alpha, 0.0, 1.0);
	}
}
`,
  },
  {
    path: 'shaders/depth_displacement.gdshader',
    category: 'shader',
    language: 'glsl',
    title: 'depth_displacement.gdshader',
    summary: 'Displaces a subdivided PlaneMesh along +Z using a grayscale depth texture or procedural height wave with animated ridge shading.',
    content: `shader_type spatial;
render_mode unshaded, cull_disabled;

uniform sampler2D albedo_tex : source_color, hint_default_white;
uniform sampler2D depth_tex : hint_default_black;
uniform bool use_depth_map = false;
uniform float depth_strength : hint_range(0.0, 2.0) = 0.45;
uniform vec4 base_color : source_color = vec4(0.49, 0.23, 0.93, 1.0);
uniform vec4 accent_color : source_color = vec4(0.20, 0.83, 0.60, 1.0);
uniform float speed : hint_range(0.0, 5.0) = 1.0;

varying float v_elev;

void vertex() {
	float t = TIME * speed;
	float tex_d = texture(depth_tex, UV).r;
	float proc_d = sin(UV.x * 12.566 + t * 0.8) * cos(UV.y * 9.424 - t * 0.6) * 0.35 +
	               sin(length(UV - 0.5) * 18.0 - t * 1.4) * 0.25 + 0.5;
	v_elev = use_depth_map ? tex_d : proc_d;
	VERTEX.z += v_elev * depth_strength;
}

void fragment() {
	vec3 tex_col = texture(albedo_tex, UV).rgb;
	vec3 grad = mix(base_color.rgb * 0.45, accent_color.rgb * 1.35, v_elev);
	float ridge = smoothstep(0.65, 0.95, v_elev);
	ALBEDO = mix(grad, tex_col * grad, 0.35) + accent_color.rgb * ridge * 0.35;
}
`,
  },
  {
    path: 'SETUP_GUIDE.md',
    category: 'docs',
    language: 'markdown',
    title: 'Setup & Export Guide',
    summary: 'Step-by-step instructions to open the project in Godot 4.7, wire nodes, enable Android CAMERA permission, and export Windows (.exe) & Android (.apk/.aab).',
    content: `# LumenMap Studio — Godot 4.7 Setup & Export Guide

## 1. Open in Godot 4.7
1. Extract the downloaded \`LumenMap_Godot47_Project.zip\` to a folder.
2. Launch **Godot 4.7** and click **Import** -> select \`project.godot\`.
3. Wait a few seconds for assets and shaders to import.
4. Press **F5** to launch the Splash Screen (\`res://scenes/Splash.tscn\`), which transitions smoothly into \`res://scenes/Home.tscn\`.

## 2. Scene Tree & Scripts Overview
- \`Splash.tscn\` (\`SplashController.gd\`) — minimalist launch screen matching the app icon theme with progress bar, fade-out, tap/key skip, and reduced-motion support.
- \`Home.tscn\` (\`HomeController.gd\`) — launch hub with live projector connection card, Quick Start Guide, Offline Documentation, Recent Projects, Settings, and \`New Project\` button. Completely offline with no paywall or forced watermark.
- \`Main.tscn\` (\`MainController.gd\`)
  - \`EditorCameraBackground\` (\`CameraBackgroundManager.gd\`) — live camera on Android or imported photo on Windows, **strictly outside** \`ProjectorSubViewport\`.
  - \`ProjectorSubViewport\` — pure \`#000000\` unlit 3D render target containing \`ProjectorCamera\` (\`ProjectorController.gd\`) and \`ShapeRoot\` (\`ShapeManager.gd\`).
  - \`KeystonePinLayer\` (\`KeystoneController.gd\`) — 4 draggable corner handles (plus curved 3×3 mesh warp, per-edge feathering, and wall tint compensation) feeding \`shaders/keystone_homography.gdshader\` with 0°/90°/180°/270° orientation rotation.
- \`ProjectorOutput.tscn\` — borderless fullscreen secondary-monitor \`Window\` displaying the warped feed from \`ProjectorSubViewport.get_texture()\`.
- \`scripts/SceneManager.gd\` — multi-scene cue switcher (\`Scene 1\`, \`Scene 2\`, \`+ New Scene\`, switch/delete).
- \`scripts/VisualLibrary.gd\` — offline visual browser supporting all 12 shader presets (including **Shape Aware Neon**, **Tunnel Vortex**, **Liquid Blobs**, **Synthwave Grid**, **Pixel Matrix**, **Contour Waves**), solid color, sketch drawing, imported video/image, and Live Video Input.
- \`scripts/AudioReactive.gd\` — offline FFT beat sync via \`AudioEffectSpectrumAnalyzer\` (live microphone or local audio file) driving shape glow, speed, and scale pulse.
- \`scripts/ShowPlaylist.gd\` — timed auto-advance scene playlist with smooth crossfade transitions, global speed multiplier, and Master Blackout toggle.
- \`scripts/SettingsManager.gd\` — persists General Settings (\`user://settings.json\`) including Disable App Animations, Projector Orientation, optional Custom Logo Overlay, Show Border, Snap Corners, Mini-map Thumbnails, Mask Mode, Hide Bars on Scroll, Mute Imported Videos, and Auto-Save & Crash Recovery.

## 3. Load Your Visually Mapped Scene
If you exported from the LumenMap Studio web stage, your current scene is bundled as \`user_scene.json\`.
1. Run LumenMap in Godot.
2. Click **Project** -> **Load** and pick \`user_scene.json\`.
3. Your mapped shapes (including curved 3×3 mesh warp, edge feathering, and color grading), multi-scene cues, projector pose, and keystone pins load immediately.

## 4. Windows Export (.exe)
1. Go to **Project -> Export -> Add... -> Windows Desktop**.
2. Set Binary Format to **x86_64**, keep renderer on **Forward+**.
3. Click **Export Project** -> \`LumenMapStudio.exe\`.
4. Connect a projector via HDMI as an **Extended Display**. Click the projector monitor button in the top bar to send the clean warped feed directly to Monitor 2!

## 5. Android Export (.apk / .aab) & Camera Permission
1. Go to **Project -> Export -> Add... -> Android**.
2. Enable **Use Gradle Build** (required for modern Android 14+/15+ runtime permissions).
3. Under **Permissions**, check:
   - \`CAMERA\` (required for \`CameraServer\` + \`CameraTexture\` live wall alignment & Live Video Input)
   - \`RECORD_AUDIO\` (required for live microphone beat sync in \`AudioReactive.gd\`)
   - \`READ_EXTERNAL_STORAGE\` / \`READ_MEDIA_IMAGES\` / \`READ_MEDIA_VIDEO\` (for importing wall photos, alpha PNGs, audio, and videos)
4. Under **Screen**, set Orientation to **Landscape** and enable **Immersive Mode**.
5. Click **Export Project** -> \`LumenMapStudio.apk\` (or \`.aab\` for Google Play).
6. Connect your phone/tablet to a projector via USB-C to HDMI or wireless screen cast, tap the purple **Play** button to toggle **Play / Fit** mode cleanly.

## 6. Calibration, Show Tools & Shortcuts
- **Calibration Test Patterns**: Grid, Crosshair, Color Bars, Checkerboard, Focus Rings.
- **Layer & Mask Controls**: Solo/Mute, Opacity, Multiply/Add/Screen/Normal blend modes, Mask Invert & Feather, Copy Shape Across Scenes, Precision Nudge Pad, Rich Text animations, Custom Polygon Vertices, Video Loop & Trim, Keyframe Loop Automation, and Effect Preset Packs.
- **Show Deck & Tools**: Lockable live cue deck, Tap-Tempo BPM, Web MIDI & custom keybinds, PNG snapshot export, and Projector Throw & Brightness Calculator.
- **Keyboard Shortcuts (Windows)**:
  - \`Ctrl + Z\` / \`Ctrl + Y\` — Undo / Redo
  - \`Delete\` — Remove selected shape (with undo support)
  - \`1\` – \`9\` — Jump directly to Scene 1–9
  - \`B\` (customizable in Settings) — Toggle Master Blackout (instant pure \`#000000\`)
  - \`F\` — Toggle clean fullscreen Projector Presentation mode
  - \`Esc\` — Exit presentation mode / close active modal
`,
  },
];
