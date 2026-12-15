using Microsoft.Xrm.Sdk;
using System;

namespace SparkCode.API.Pdf
{
    /// <displayName>Rotate PDF Page</displayName>
    /// <summary>Applies a clockwise correction to a single-page Base64 PDF.</summary>
    /// <param name="InputPdf" type="string">Single-page PDF encoded as Base64.</param>
    /// <param name="ClockwiseDegrees" type="integer">Clockwise correction of 0, 90, 180 or 270 degrees.</param>
    /// <param name="Results" type="string" direction="output">Base64-encoded corrected PDF.</param>
    public class RotatePage : IPlugin
    {
        public void Execute(IServiceProvider serviceProvider)
        {
            var ctx = new Context(serviceProvider);
            var inputPdf = ctx.GetInputParameter<string>("InputPdf", true, null, false);
            var clockwiseDegrees = ctx.GetInputParameter<int>("ClockwiseDegrees", true);
            var result = SparkCode.Pdf.ExtractPages.RotatePage(inputPdf, clockwiseDegrees);
            ctx.SetOutputParameter("Results", result);
        }
    }
}
