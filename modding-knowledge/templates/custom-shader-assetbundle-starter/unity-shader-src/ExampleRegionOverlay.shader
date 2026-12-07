Shader "Futile/ExampleRegionOverlay"
{
    Properties
    {
        _MainTex ("Base (RGB) Trans (A)", 2D) = "white" {}
    }

    SubShader
    {
        Tags
        {
            "Queue" = "Transparent"
            "IgnoreProjector" = "True"
            "RenderType" = "Transparent"
        }

        ZWrite Off
        Cull Off
        Blend SrcAlpha OneMinusSrcAlpha

        Pass
        {
            CGPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag
            // Optional Rain World Watcher v1.11.8 shader variants when sampling level textures:
            // #pragma multi_compile _ RIPPLE
            // #pragma multi_compile _ COMBINEDLEVEL
            #include "UnityCG.cginc"

            sampler2D _MainTex;
            float4 _MainTex_ST;
            sampler2D _PalTex;
            float _CustomTintStrength;
            float _CustomWaveSpeed;

            struct appdata_t
            {
                float4 vertex : POSITION;
                float4 color  : COLOR;
                float2 texcoord : TEXCOORD0;
            };

            struct v2f
            {
                float4 vertex : SV_POSITION;
                fixed4 color  : COLOR;
                float2 uv     : TEXCOORD0;
            };

            v2f vert(appdata_t v)
            {
                v2f o;
                o.vertex = UnityObjectToClipPos(v.vertex);
                o.uv = TRANSFORM_TEX(v.texcoord, _MainTex);
                o.color = v.color;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float wave = 0.5 + 0.5 * sin(i.uv.y * 12.0 + _Time.y * max(_CustomWaveSpeed, 0.01));
                fixed4 texCol = tex2D(_MainTex, i.uv) * i.color;
                float alpha = saturate(_CustomTintStrength) * (0.15 + 0.15 * wave) * texCol.a;
                return fixed4(texCol.rgb, alpha);
            }
            ENDCG
        }
    }
}
